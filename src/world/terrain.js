import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getMacroWorld } from './macroWorld.js';
import {
  buildInstancedTrees,
  getTreeColliderRadius,
  getTreeScale,
  selectTreeSpeciesForLocation
} from './trees.js';
import {
  buildInstancedVegetation,
  getChunkVegetationAttempts,
  getVegetationScale,
  selectVegetationForLocation
} from './vegetation.js';

// --- Fast deterministic noise for local walking-scale terrain micro-detail ---
function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbmLocal(x, z) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    v += valueNoise2D(x * freq, z * freq) * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return v;
}

// --- Coastline & Port Merrick Eastern River Helpers (unified with macroWorld.eastern_river) ---
export function getCoastlineX(z) {
  return getMacroWorld().getCoastlineX(z);
}

export const EASTERN_WATERFALL = {
  z: -176,
  drop: 7.5,
  lipHalfWidth: 7.2,
  forwardThrow: 4.8,
  poolZ: -168,
  poolExtraWidth: 5.8
};

export function getEasternRiverCenterX(z) {
  return 62 + Math.sin(z * 0.017) * 14 + Math.cos(z * 0.0085) * 8;
}

export function getEasternRiverHalfWidth(z) {
  const natural = 8.4 + Math.sin(z * 0.023 + 1.1) * 1.3 + Math.cos(z * 0.041) * 0.5;
  const nearRoad = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 4, 24);
  const nearRail = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z - WORLD_CONFIG.prototypeBounds.railZ), 4, 22);
  const crossingPinch = Math.max(nearRoad, nearRail);
  let hw = THREE.MathUtils.lerp(natural, 7.6, crossingPinch);

  const lipDist = Math.abs(z - EASTERN_WATERFALL.z);
  const lipPinch = 1.0 - THREE.MathUtils.smoothstep(lipDist, 2.0, 12.0);
  hw = THREE.MathUtils.lerp(hw, EASTERN_WATERFALL.lipHalfWidth, lipPinch);

  const poolDist = Math.abs(z - EASTERN_WATERFALL.poolZ);
  const poolBulge = Math.exp(-(poolDist * poolDist) / (2 * 9.5 * 9.5)) * EASTERN_WATERFALL.poolExtraWidth;
  return hw + poolBulge;
}

export function getEasternRiverWaterY(z) {
  const base = -0.92 - z * 0.0011;
  const fallStep = 1.0 - THREE.MathUtils.smoothstep(z, EASTERN_WATERFALL.z - 1.2, EASTERN_WATERFALL.z + 3.8);
  return base + fallStep * EASTERN_WATERFALL.drop;
}

export function getEasternCreekCenterX(z) {
  return getEasternRiverCenterX(z);
}

// Legacy aliases kept for villageLayout.js compatibility
export function getAshfordCreekCenterX(z) {
  return -4365 + Math.sin(z * 0.021) * 9 + Math.cos(z * 0.011) * 5;
}
export function getAshfordCreekHalfWidth(z) {
  return 4.3 + Math.sin(z * 0.029) * 0.7;
}
export function getAshfordCreekWaterY(z) {
  return 22.0 - z * 0.0009;
}
export function getCreekCenterX(z) {
  return getAshfordCreekCenterX(z);
}
export function getRoadCenterZ() {
  return 0;
}

// Reusable scratch buffer so getTerrainHeight never allocates per vertex
const _riverHits = [];

/**
 * Unified multi-river carving that:
 * 1. Smoothly merges river confluences (never raises a dirt bank across an intersecting river's channel!)
 * 2. Never raises land levees inside or near lakes (only carves downward at lake inlets/outlets!)
 * 3. Supports diverse per-river widths and deep channels (up to 8m deep on mighty mainstems!).
 */
function carveRiversUnified(h, hits, lakeHit, plateau) {
  if (hits.length === 0) return h;

  // Suppress bank raising near or inside any lake so rivers merge seamlessly into open lake water!
  const lakeBankSuppress = lakeHit ? 1.0 - THREE.MathUtils.smoothstep(lakeHit.normDist, 0.94, 1.28) : 0.0;
  const plateauAtten = plateau ? 1.0 - plateau.blend * 0.88 : 1.0;
  if (plateauAtten <= 0.001) return h;

  // Pass 1: Evaluate channel depths across ALL overlapping rivers so confluences form one continuous deep bed
  let maxChannelBlend = 0;
  let deepestChannelY = Infinity;
  let maxValleyBlend = 0;
  let weightedBankY = 0;
  let bankWeightSum = 0;

  for (let i = 0; i < hits.length; i++) {
    const r = hits[i];
    if (r.inLake && lakeHit && lakeHit.inside) continue;

    const hw = r.halfWidth;
    const bankY = r.waterY + 0.95;

    // Valley slope blend (suppressed near lakes!)
    const vBlend = (1.0 - THREE.MathUtils.smoothstep(r.dist, hw + 2.4, hw + r.valleyReach)) * (1.0 - lakeBankSuppress);
    if (vBlend > 0) {
      if (vBlend > maxValleyBlend) maxValleyBlend = vBlend;
      weightedBankY += bankY * vBlend;
      bankWeightSum += vBlend;
    }

    // Channel cross-section cut
    const bankOuter = hw + 3.8;
    if (r.dist < bankOuter) {
      let channelY;
      if (r.dist >= hw) {
        const bt = THREE.MathUtils.smoothstep(r.dist, hw, bankOuter);
        channelY = THREE.MathUtils.lerp(r.waterY, bankY, bt);
      } else {
        const u = r.dist / Math.max(0.5, hw);
        const profile = Math.pow(Math.max(0, 1.0 - u * u), 1.25);
        channelY = r.waterY - r.channelDepth * profile;
      }

      // Near a lake rim, never raise ground above existing lake basin — only cut downward for the inlet/outlet
      if (lakeBankSuppress > 0.01 && channelY > h) {
        channelY = h;
      }

      const cBlend = 1.0 - THREE.MathUtils.smoothstep(r.dist, hw + 2.2, bankOuter);
      if (cBlend > maxChannelBlend) maxChannelBlend = cBlend;
      if (channelY < deepestChannelY) deepestChannelY = channelY;
    }
  }

  let outH = h;
  // Apply smooth valley banks ONLY outside any active river channel (never builds a bank across a merging river!)
  if (maxValleyBlend > 0 && bankWeightSum > 0) {
    const avgBankY = weightedBankY / bankWeightSum;
    const safeValleyBlend = maxValleyBlend * (1.0 - maxChannelBlend);
    outH = THREE.MathUtils.lerp(outH, avgBankY, safeValleyBlend * plateauAtten);
  }

  // Apply the deepest combined channel cut cleanly
  if (maxChannelBlend > 0 && deepestChannelY < Infinity) {
    outH = THREE.MathUtils.lerp(outH, deepestChannelY, maxChannelBlend * plateauAtten);
  }

  return outH;
}

// =============================================================================
// UNIFIED 40 KM x 25 KM DETERMINISTIC HEIGHTFIELD
// =============================================================================
export function getTerrainHeight(x, z) {
  const mw = getMacroWorld();
  const w = mw.getBiomeWeights(x, z);
  let h = mw.getBaseElevation(x, z, w);

  // Query nearest road/rail corridor for smooth cut-and-fill grading along trails
  const route = mw.queryRoute(x, z);
  let corridorMask = 0;
  if (route.roadDist < 15.0 || route.railDist < 13.0) {
    const roadM = route.roadDist < 15.0 ? 1.0 - THREE.MathUtils.smoothstep(route.roadDist, 5.2, 15.0) : 0;
    const railM = route.railDist < 13.0 ? 1.0 - THREE.MathUtils.smoothstep(route.railDist, 4.2, 13.0) : 0;
    corridorMask = Math.max(roadM, railM);
    if (corridorMask > 0.01) {
      const useRail = railM > roadM;
      const dx = useRail ? route.railDirX : route.roadDirX;
      const dz = useRail ? route.railDirZ : route.roadDirZ;
      // 5-tap longitudinal low-pass filter along travel direction smooths abrupt ridges, gullies & steep drops
      const hm2 = mw.getBaseElevation(x - dx * 64, z - dz * 64);
      const hm1 = mw.getBaseElevation(x - dx * 32, z - dz * 32);
      const hp1 = mw.getBaseElevation(x + dx * 32, z + dz * 32);
      const hp2 = mw.getBaseElevation(x + dx * 64, z + dz * 64);
      const hSmooth = (hm2 + 2.0 * hm1 + 3.0 * h + 2.0 * hp1 + hp2) / 9.0;
      h = THREE.MathUtils.lerp(h, hSmooth, corridorMask * 0.85);
    }
  }

  // Subtle walking-scale micro-terrain detail (damped along roads & rails so trails stay smooth & rideable!)
  const landMask = THREE.MathUtils.smoothstep(w.inlandDist, 20, 260);
  if (landMask > 0.001) {
    const detailAmp =
      2.2 * w.seaboard +
      3.8 * w.borderlands +
      4.4 * w.forest +
      1.6 * w.plains +
      3.6 * w.mesas +
      6.2 * w.mountains;
    const micro = (fbmLocal(x * 0.015 + 4.1, z * 0.015 - 2.3) - 0.5) * detailAmp;
    h += micro * landMask * (1.0 - corridorMask * 0.92);
  }

  // 1. Settlement & Native Village flat plateaus across all 40 km x 25 km
  const plateau = mw.querySettlementPlateau(x, z);
  if (plateau) {
    h = THREE.MathUtils.lerp(h, plateau.plateauY, plateau.blend);
  }

  // 2. Port Merrick Eastern Corridor Highway (z = 0) & Rail (z = -56) approach across Eastern River
  if (x >= -190 && x <= 316 && Math.abs(z) <= 95) {
    const endFade = THREE.MathUtils.smoothstep(x, -190, -110);
    const roadFlat = (1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 5.5, 19)) * endFade;
    if (roadFlat > 0) h = THREE.MathUtils.lerp(h, 0, roadFlat * 0.92);

    const railZ = WORLD_CONFIG.prototypeBounds.railZ;
    const railFlat =
      (1.0 - THREE.MathUtils.smoothstep(Math.abs(z - railZ), 5.5, 17)) *
      endFade *
      (1.0 - THREE.MathUtils.smoothstep(x, 295, 314));
    if (railFlat > 0) h = THREE.MathUtils.lerp(h, 0, railFlat * 0.94);
  }

  // 3. Natural Lake Basins (all 7 lakes carved cleanly below lake.waterY)
  const lakeHit = mw.queryLake(x, z);
  if (lakeHit) {
    if (lakeHit.inside) {
      const depthProfile = Math.pow(Math.max(0, 1.0 - lakeHit.normDist * lakeHit.normDist), 0.72);
      const bedY = lakeHit.waterY - Math.min(11.0, lakeHit.depth * 0.55) * depthProfile - 0.45;
      h = Math.min(h, bedY);
    } else {
      const bankT = 1.0 - THREE.MathUtils.smoothstep(lakeHit.normDist, 1.0, 1.52);
      h = THREE.MathUtils.lerp(h, lakeHit.waterY + 1.25, bankT * 0.85);
    }
  }

  // 4. Unified Multi-River Carving (including continuous Eastern River through Port Merrick & Merrick Highland Falls!)
  const riversAt = mw.queryRiversAt(x, z, _riverHits);
  if (riversAt.length > 0) {
    // Deepen plunge pool right below Merrick Highland Falls
    if (x > 20 && x < 110 && Math.abs(z - EASTERN_WATERFALL.poolZ) < 28) {
      const poolDist = Math.abs(z - EASTERN_WATERFALL.poolZ);
      const boost = Math.exp(-(poolDist * poolDist) / (2 * 9.0 * 9.0)) * 1.8;
      for (let i = 0; i < riversAt.length; i++) {
        if (riversAt[i].river.id === 'eastern_river') {
          riversAt[i].channelDepth += boost;
        }
      }
    }
    h = carveRiversUnified(h, riversAt, lakeHit, plateau);
  }

  // 4b. Smooth Bridge-Approach Embankment Grading (prevents steep riverbank cliffs beside any bridge!)
  const bridgeApproach = mw.queryBridgeApproach ? mw.queryBridgeApproach(x, z) : null;
  if (bridgeApproach) {
    h = THREE.MathUtils.lerp(h, bridgeApproach.targetY, bridgeApproach.blend);
  }

  // 5. Atlantic Coastline Drop-Off along the entire 25 km Eastern Shore
  const coastX = w.coastX;
  const isPortMerrickHarbor = Math.abs(z) <= 84;
  const isCapeHalcyonHarbor = Math.abs(z + 7400) <= 84;
  if (isPortMerrickHarbor || isCapeHalcyonHarbor) {
    const seaT = THREE.MathUtils.smoothstep(x, coastX - 0.5, coastX + 10.0);
    h = THREE.MathUtils.lerp(h, -4.8, seaT);
  } else if (x > coastX - 38) {
    const beachFlatten = THREE.MathUtils.smoothstep(x, coastX - 38, coastX - 4);
    h = THREE.MathUtils.lerp(h, Math.min(h, 1.6), beachFlatten * 0.75);
    const seaT = THREE.MathUtils.smoothstep(x, coastX - 6, coastX + 28);
    h = THREE.MathUtils.lerp(h, -6.5, seaT);
  }

  return h;
}

// =============================================================================
// CHUNKED MULTI-LOD 40 KM x 25 KM STREAMING TERRAIN ENGINE
// =============================================================================
const CHUNK_SIZE = 128;
const VIEW_CHUNKS = 9;
const MAX_CHUNKS_PER_FRAME = 1;

const C_SEABOARD_LO = new THREE.Color(0x586b3a);
const C_SEABOARD_HI = new THREE.Color(0x768546);
const C_BORDER_LO = new THREE.Color(0x63753d);
const C_BORDER_HI = new THREE.Color(0x888b4b);
const C_FOREST_LO = new THREE.Color(0x325236);
const C_FOREST_HI = new THREE.Color(0x476b43);
const C_PLAINS_LO = new THREE.Color(0x9a8f4d);
const C_PLAINS_HI = new THREE.Color(0xb8a35c);
const C_MESA_LO = new THREE.Color(0xb86d42);
const C_MESA_HI = new THREE.Color(0xd28b56);
const C_GORGE_STRATA = new THREE.Color(0x963c28);
const C_MTN_LO = new THREE.Color(0x706c64);
const C_MTN_HI = new THREE.Color(0x8e8980);
const C_SNOW = new THREE.Color(0xdedcd6);
const C_EMERALD = new THREE.Color(0x3d824b);
const C_DIRT = new THREE.Color(WORLD_CONFIG.palette.dirtRoad);
const C_URBAN = new THREE.Color(WORLD_CONFIG.palette.cobbleBase);
const C_BALLAST = new THREE.Color(WORLD_CONFIG.palette.railBallast);
const C_RIVERBED = new THREE.Color(WORLD_CONFIG.palette.creekBed);
const C_RIVERDEEP = new THREE.Color(WORLD_CONFIG.palette.riverBedDeep || 0x5c685e);
const C_SAND = new THREE.Color(WORLD_CONFIG.palette.sandCoast);
const C_CLIFF_ROCK = new THREE.Color(0x6a635a);
const C_MESA_CLIFF = new THREE.Color(0x9f4c30);

let _sharedTerrainMat = null;
let _sharedRockGeo = null;
let _sharedRockMats = null;

function ensureSharedChunkAssets() {
  if (_sharedTerrainMat) return;
  _sharedTerrainMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    dithering: true
  });
  _sharedRockGeo = new THREE.DodecahedronGeometry(1.0, 0);

  _sharedRockMats = {
    granite: new THREE.MeshLambertMaterial({ color: 0x6f6860, flatShading: true }),
    sandstone: new THREE.MeshLambertMaterial({ color: 0xa65838, flatShading: true }),
    mossy: new THREE.MeshLambertMaterial({ color: 0x5c6252, flatShading: true })
  };
}

function computeTerrainNormal(x, z, eps = 2.0) {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2.0 * eps;
  const nz = hD - hU;
  const invLen = 1.0 / Math.hypot(nx, ny, nz);
  return [nx * invLen, ny * invLen, nz * invLen];
}

const _cTmp = new THREE.Color();
const _cBiome = new THREE.Color();
const _cRock = new THREE.Color();
const _colorRiverHits = [];

function sampleTerrainVertexColor(x, z, y, ny, outColor) {
  const mw = getMacroWorld();
  const w = mw.getBiomeWeights(x, z);
  const tint = valueNoise2D(x * 0.045, z * 0.045);

  const r =
    THREE.MathUtils.lerp(C_SEABOARD_LO.r, C_SEABOARD_HI.r, tint) * w.seaboard +
    THREE.MathUtils.lerp(C_BORDER_LO.r, C_BORDER_HI.r, tint) * w.borderlands +
    THREE.MathUtils.lerp(C_FOREST_LO.r, C_FOREST_HI.r, tint) * w.forest +
    THREE.MathUtils.lerp(C_PLAINS_LO.r, C_PLAINS_HI.r, tint) * w.plains +
    THREE.MathUtils.lerp(C_MESA_LO.r, C_MESA_HI.r, tint) * w.mesas +
    THREE.MathUtils.lerp(C_MTN_LO.r, C_MTN_HI.r, tint) * w.mountains;
  const g =
    THREE.MathUtils.lerp(C_SEABOARD_LO.g, C_SEABOARD_HI.g, tint) * w.seaboard +
    THREE.MathUtils.lerp(C_BORDER_LO.g, C_BORDER_HI.g, tint) * w.borderlands +
    THREE.MathUtils.lerp(C_FOREST_LO.g, C_FOREST_HI.g, tint) * w.forest +
    THREE.MathUtils.lerp(C_PLAINS_LO.g, C_PLAINS_HI.g, tint) * w.plains +
    THREE.MathUtils.lerp(C_MESA_LO.g, C_MESA_HI.g, tint) * w.mesas +
    THREE.MathUtils.lerp(C_MTN_LO.g, C_MTN_HI.g, tint) * w.mountains;
  const b =
    THREE.MathUtils.lerp(C_SEABOARD_LO.b, C_SEABOARD_HI.b, tint) * w.seaboard +
    THREE.MathUtils.lerp(C_BORDER_LO.b, C_BORDER_HI.b, tint) * w.borderlands +
    THREE.MathUtils.lerp(C_FOREST_LO.b, C_FOREST_HI.b, tint) * w.forest +
    THREE.MathUtils.lerp(C_PLAINS_LO.b, C_PLAINS_HI.b, tint) * w.plains +
    THREE.MathUtils.lerp(C_MESA_LO.b, C_MESA_HI.b, tint) * w.mesas +
    THREE.MathUtils.lerp(C_MTN_LO.b, C_MTN_HI.b, tint) * w.mountains;

  _cBiome.setRGB(r, g, b);

  if (w.mesas > 0.3 && x > -29800 && x < -17200 && z > 2000 && z < 6600 && y < 120) {
    const strata = 0.5 + 0.5 * Math.sin(y * 0.42);
    const gorgeT = THREE.MathUtils.clamp((120 - y) / 70, 0, 1) * (0.45 + strata * 0.35);
    _cBiome.lerp(C_GORGE_STRATA, gorgeT);
  }

  const hv = mw.hiddenValley;
  const vDist = Math.hypot((x - hv.cx) / hv.rx, (z - hv.cz) / hv.rz);
  if (vDist < 1.05) {
    _cBiome.lerp(C_EMERALD, (1.0 - vDist / 1.05) * 0.68);
  }

  const slope = 1.0 - ny;
  if (slope > 0.08) {
    const rockT = THREE.MathUtils.smoothstep(slope, 0.08, 0.34);
    _cRock.copy(C_CLIFF_ROCK).lerp(C_MESA_CLIFF, THREE.MathUtils.clamp(w.mesas * 1.3, 0, 1));
    _cBiome.lerp(_cRock, rockT * 0.86);
  }

  if (y > 245 && w.mountains > 0.2) {
    const snowAlt = THREE.MathUtils.smoothstep(y, 245, 330);
    const snowSlope = 1.0 - THREE.MathUtils.smoothstep(slope, 0.22, 0.48);
    _cBiome.lerp(C_SNOW, snowAlt * snowSlope * 0.92);
  }

  // Submerged water depth across ALL lakes & overlapping rivers
  let maxSubmerged = -99;
  const lakeHit = mw.queryLake(x, z);
  if (lakeHit && lakeHit.normDist < 1.08) {
    maxSubmerged = Math.max(maxSubmerged, lakeHit.waterY - y);
  }
  const riversAt = mw.queryRiversAt(x, z, _colorRiverHits);
  for (let i = 0; i < riversAt.length; i++) {
    const rh = riversAt[i];
    if (rh.dist < rh.halfWidth + 2.8) {
      maxSubmerged = Math.max(maxSubmerged, rh.waterY - y);
    }
  }
  const dryLandMask = 1.0 - THREE.MathUtils.smoothstep(maxSubmerged, -0.32, 0.08);

  // Port Merrick urban stone underlay
  if (x >= 126 && x <= 316 && Math.abs(z) <= 74) {
    const edgeX = THREE.MathUtils.smoothstep(x, 126, 138);
    const edgeZ = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 64, 74);
    _cBiome.lerp(C_URBAN, edgeX * edgeZ * 0.72);
  }

  // Continuous roads & railroad ballast (unified from Port Merrick west across the entire 40 km frontier!)
  const route = mw.queryRoute(x, z);
  if (route.roadDist < 8.5) {
    const rMask = (1.0 - THREE.MathUtils.smoothstep(route.roadDist, 3.6, 8.0)) * dryLandMask;
    _cBiome.lerp(C_DIRT, rMask * 0.82);
  }
  // Railroad ballast ground path stays hidden until tracks are constructed progressively (corridor grading remains intact in code)
  if (WORLD_CONFIG.showRailBallast && route.railDist < 6.5) {
    const railM = (1.0 - THREE.MathUtils.smoothstep(route.railDist, 2.2, 5.8)) * dryLandMask;
    _cBiome.lerp(C_BALLAST, railM * 0.90);
  }

  // Wet pebble/sand riverbed & lakebed
  if (maxSubmerged > -0.22) {
    const wetEdge = THREE.MathUtils.smoothstep(maxSubmerged, -0.22, 0.14);
    const deepT = THREE.MathUtils.smoothstep(maxSubmerged, 0.25, 2.6);
    _cBiome.lerp(C_RIVERBED, wetEdge * 0.85);
    _cBiome.lerp(C_RIVERDEEP, deepT * 0.7);
  }

  // Sandy coastal beach & Atlantic seabed
  const coastX = w.coastX;
  if (x > coastX - 18) {
    const isHarbor = Math.abs(z) <= 84 || Math.abs(z + 7400) <= 84;
    const sandBlend = isHarbor
      ? THREE.MathUtils.smoothstep(x, coastX, coastX + 6)
      : THREE.MathUtils.smoothstep(x, coastX - 18, coastX + 4) * 0.86;
    _cBiome.lerp(C_SAND, sandBlend);
  }

  outColor.copy(_cBiome);
}

function buildChunkTerrainGeometry(centerX, centerZ, segs, addSkirt) {
  const half = CHUNK_SIZE * 0.5;
  const gridCols = segs + 1;
  const gridVertCount = gridCols * gridCols;
  const skirtEdgeCount = addSkirt ? gridCols * 4 : 0;
  const totalVerts = gridVertCount + skirtEdgeCount;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  const step = CHUNK_SIZE / segs;
  const normEps = Math.max(1.5, step * 0.5);

  for (let iz = 0; iz <= segs; iz++) {
    const lz = -half + iz * step;
    const wz = centerZ + lz;
    for (let ix = 0; ix <= segs; ix++) {
      const lx = -half + ix * step;
      const wx = centerX + lx;
      const idx = iz * gridCols + ix;
      const y = getTerrainHeight(wx, wz);
      const [nx, ny, nz] = computeTerrainNormal(wx, wz, normEps);

      positions[idx * 3] = lx;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = lz;

      normals[idx * 3] = nx;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = nz;

      sampleTerrainVertexColor(wx, wz, y, ny, _cTmp);
      colors[idx * 3] = _cTmp.r;
      colors[idx * 3 + 1] = _cTmp.g;
      colors[idx * 3 + 2] = _cTmp.b;
    }
  }

  const indices = [];
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * gridCols + ix;
      const b = a + 1;
      const c = a + gridCols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  if (addSkirt) {
    const skirtDrop = 14.0;
    let nextVert = gridVertCount;

    const addEdgeSkirt = (edgeIndices, flipWinding) => {
      const startSkirt = nextVert;
      for (let i = 0; i < edgeIndices.length; i++) {
        const src = edgeIndices[i];
        positions[nextVert * 3] = positions[src * 3];
        positions[nextVert * 3 + 1] = positions[src * 3 + 1] - skirtDrop;
        positions[nextVert * 3 + 2] = positions[src * 3 + 2];
        normals[nextVert * 3] = normals[src * 3];
        normals[nextVert * 3 + 1] = normals[src * 3 + 1];
        normals[nextVert * 3 + 2] = normals[src * 3 + 2];
        colors[nextVert * 3] = colors[src * 3];
        colors[nextVert * 3 + 1] = colors[src * 3 + 1];
        colors[nextVert * 3 + 2] = colors[src * 3 + 2];
        nextVert++;
      }
      for (let i = 0; i < edgeIndices.length - 1; i++) {
        const t0 = edgeIndices[i];
        const t1 = edgeIndices[i + 1];
        const b0 = startSkirt + i;
        const b1 = startSkirt + i + 1;
        if (flipWinding) {
          indices.push(t0, t1, b0, t1, b1, b0);
        } else {
          indices.push(t0, b0, t1, t1, b0, b1);
        }
      }
    };

    const north = [], south = [], west = [], east = [];
    for (let i = 0; i < gridCols; i++) {
      north.push(i);
      south.push(segs * gridCols + i);
      west.push(i * gridCols);
      east.push(i * gridCols + segs);
    }
    addEdgeSkirt(north, false);
    addEdgeSkirt(south, true);
    addEdgeSkirt(west, true);
    addEdgeSkirt(east, false);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

const _propRiverHits = [];

function populateChunkProps(chunkGroup, cx, cz, lod, localColliders) {
  if (lod >= 2) return;
  const mw = getMacroWorld();
  const half = CHUNK_SIZE * 0.5;

  if (cx - half > mw.getCoastlineX(cz) + 60) return;

  const chunkSeed = Math.imul(Math.floor(cx / CHUNK_SIZE), 73856093) ^ Math.imul(Math.floor(cz / CHUNK_SIZE), 19349663);
  const rand = (i, salt) => hash2(i + (chunkSeed & 0xffff) * 0.013, salt + ((chunkSeed >>> 16) & 0xffff) * 0.017);

  const speciesBuckets = new Map();
  const rockBuckets = { granite: [], sandstone: [], mossy: [] };
  const vegBuckets = new Map();

  const isDetailLod = lod === 0;
  // Match tree & rock density across LOD 0 and LOD 1 (same InstancedMesh draw calls, zero mid-range pop-in!)
  const treeAttempts = 46;
  const rockAttempts = 14;
  const vegAttempts = isDetailLod ? getChunkVegetationAttempts(mw.getBiomeWeights(cx, cz)) : 0;
  const hv = mw.hiddenValley;

  const isBlocked = (wx, wz, pad = 4.0) => {
    if (wx > mw.getCoastlineX(wz) - 6) return true;
    const plat = mw.querySettlementPlateau(wx, wz);
    if (plat && (plat.inside || plat.blend > 0.55)) return true;
    const lake = mw.queryLake(wx, wz);
    if (lake && lake.normDist < 1.08) return true;
    const route = mw.queryRoute(wx, wz);
    if (route.roadDist < 8.0 || route.railDist < 8.0) return true;
    if (Math.hypot(wx - getEasternRiverCenterX(EASTERN_WATERFALL.z), wz - EASTERN_WATERFALL.z) < 18.0) return true;
    const revs = mw.queryRiversAt(wx, wz, _propRiverHits);
    for (let i = 0; i < revs.length; i++) {
      if (revs[i].dist < revs[i].halfWidth + pad) return true;
    }
    return false;
  };

  for (let i = 0; i < treeAttempts; i++) {
    const wx = cx - half + 4 + rand(i, 1.3) * (CHUNK_SIZE - 8);
    const wz = cz - half + 4 + rand(i, 2.7) * (CHUNK_SIZE - 8);
    if (isBlocked(wx, wz, 3.8)) continue;

    const w = mw.getBiomeWeights(wx, wz);
    const y = getTerrainHeight(wx, wz);
    if (y < 0.35) continue;

    const [, ny] = computeTerrainNormal(wx, wz, 2.0);
    if (ny < 0.80) continue;

    const sub = mw.getSubBiome(wx, wz, w, y);
    const roll = rand(i, 5.1);

    // Check riparian / lakeside proximity (banks within ~28m of rivers or lakeshore rim)
    let isNearWater = false;
    const lake = mw.queryLake(wx, wz);
    if (lake && lake.normDist < 1.34) {
      isNearWater = true;
    } else {
      for (let rIdx = 0; rIdx < _propRiverHits.length; rIdx++) {
        const rh = _propRiverHits[rIdx];
        if (rh.dist < rh.halfWidth + 28.0) {
          isNearWater = true;
          break;
        }
      }
    }

    const inHiddenValley = Math.hypot((wx - hv.cx) / hv.rx, (wz - hv.cz) / hv.rz) < 1.02;

    // Biome-aware density gating (sparse desert flora, open plains with lush riparian galleries)
    if (w.mesas > 0.42) {
      const desertGate = isNearWater ? 0.44 : sub.moisture > 0.54 ? 0.30 : 0.24;
      if (roll > desertGate) continue;
    } else {
      let effectiveDensity = sub.treeDensity * 0.92;
      if (isNearWater && w.plains > 0.35) {
        effectiveDensity = Math.max(effectiveDensity, 0.52);
      } else if (inHiddenValley) {
        effectiveDensity = Math.max(effectiveDensity, 0.68);
      }
      if (roll > effectiveDensity) continue;
    }

    // Smooth ~300m stand/grove noise so species form realistic forest patches & keep per-chunk draw calls low
    const groveNoise = valueNoise2D(wx * 0.0032 + 19.7, wz * 0.0032 - 11.3);
    const spId = selectTreeSpeciesForLocation({
      weights: w,
      elevation: y,
      moisture: sub.moisture ?? 0.5,
      canopyPatch: sub.canopyPatch ?? 0.5,
      groveNoise,
      z: wz,
      isNearWater,
      inHiddenValley,
      roll: rand(i, 7.9)
    });

    const scale = getTreeScale(spId, rand(i, 4.1));
    const item = { x: wx, y, z: wz, scale, rotY: rand(i, 9.2) * Math.PI * 2, colorT: rand(i, 33.1) };
    let bucket = speciesBuckets.get(spId);
    if (!bucket) {
      bucket = [];
      speciesBuckets.set(spId, bucket);
    }
    bucket.push(item);

    if (isDetailLod) {
      const r = getTreeColliderRadius(spId, scale);
      localColliders.push(new THREE.Box3(
        new THREE.Vector3(wx - r, y - 0.5, wz - r),
        new THREE.Vector3(wx + r, y + 4.5 * scale, wz + r)
      ));
    }
  }

  for (const [spId, list] of speciesBuckets.entries()) {
    if (list.length > 0) {
      buildInstancedTrees(chunkGroup, spId, list, {
        offsetX: cx,
        offsetZ: cz,
        castShadow: isDetailLod,
        maxVariants: isDetailLod ? null : 1
      });
    }
  }

  const dummy = new THREE.Object3D();
  for (let i = 0; i < rockAttempts; i++) {
    const wx = cx - half + 4 + rand(i, 11.4) * (CHUNK_SIZE - 8);
    const wz = cz - half + 4 + rand(i, 12.8) * (CHUNK_SIZE - 8);
    if (isBlocked(wx, wz, 0.8)) continue;

    const w = mw.getBiomeWeights(wx, wz);
    const y = getTerrainHeight(wx, wz);
    if (y < -0.6) continue;

    const densityGate = w.mountains * 0.95 + w.mesas * 0.85 + w.forest * 0.55 + w.borderlands * 0.45 + w.seaboard * 0.4 + w.plains * 0.16;
    if (rand(i, 13.7) > densityGate) continue;

    const sx = 0.75 + rand(i, 14.1) * (w.mountains > 0.4 || w.mesas > 0.4 ? 3.2 : 2.0);
    const sy = 0.55 + rand(i, 15.2) * (w.mountains > 0.4 || w.mesas > 0.4 ? 2.4 : 1.3);
    const sz = 0.75 + rand(i, 16.3) * (w.mountains > 0.4 || w.mesas > 0.4 ? 3.0 : 1.9);
    const rot = rand(i, 17.4) * Math.PI * 2;
    const kind = w.mesas > 0.4 ? 'sandstone' : w.forest > 0.4 ? 'mossy' : 'granite';
    rockBuckets[kind].push({ x: wx, y, z: wz, sx, sy, sz, rot });

    if (isDetailLod) {
      const rx = sx * 0.72;
      const rz = sz * 0.72;
      localColliders.push(new THREE.Box3(
        new THREE.Vector3(wx - rx, y - 0.5, wz - rz),
        new THREE.Vector3(wx + rx, y + sy * 1.05, wz + rz)
      ));
    }
  }

  for (const [kind, list] of Object.entries(rockBuckets)) {
    if (list.length === 0) continue;
    const mesh = new THREE.InstancedMesh(_sharedRockGeo, _sharedRockMats[kind], list.length);
    mesh.castShadow = isDetailLod;
    mesh.receiveShadow = true;
    mesh.userData.sharedGeo = true;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      dummy.position.set(r.x - cx, r.y + r.sy * 0.22, r.z - cz);
      dummy.rotation.set(r.rot * 0.3, r.rot, r.rot * 0.2);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    chunkGroup.add(mesh);
  }

  if (vegAttempts > 0) {
    for (let i = 0; i < vegAttempts; i++) {
      const wx = cx - half + 3 + rand(i, 21.1) * (CHUNK_SIZE - 6);
      const wz = cz - half + 3 + rand(i, 22.3) * (CHUNK_SIZE - 6);
      if (isBlocked(wx, wz, 1.4)) continue;

      const y = getTerrainHeight(wx, wz);
      if (y < 0.25 || y > 282) continue;

      // Skip sheer cliff faces so ground flora never floats sideways off canyon walls
      const [, ny] = computeTerrainNormal(wx, wz, 2.0);
      if (ny < 0.78) continue;

      const w = mw.getBiomeWeights(wx, wz);
      const sub = mw.getSubBiome(wx, wz, w, y);

      let isNearWater = false;
      const lake = mw.queryLake(wx, wz);
      if (lake && lake.normDist < 1.24) {
        isNearWater = true;
      } else {
        for (let rIdx = 0; rIdx < _propRiverHits.length; rIdx++) {
          const rh = _propRiverHits[rIdx];
          if (rh.dist < rh.halfWidth + 13.0) {
            isNearWater = true;
            break;
          }
        }
      }

      const inHiddenValley = Math.hypot((wx - hv.cx) / hv.rx, (wz - hv.cz) / hv.rz) < 1.02;
      const patchNoise = valueNoise2D(wx * 0.018 + 7.3, wz * 0.018 - 4.9);

      const spId = selectVegetationForLocation({
        weights: w,
        elevation: y,
        moisture: sub.moisture ?? 0.5,
        canopyPatch: sub.canopyPatch ?? 0.5,
        patchNoise,
        z: wz,
        isNearWater,
        inHiddenValley,
        roll: rand(i, 25.9)
      });

      const scale = getVegetationScale(spId, rand(i, 23.5));
      let bucket = vegBuckets.get(spId);
      if (!bucket) {
        bucket = [];
        vegBuckets.set(spId, bucket);
      }
      bucket.push({
        x: wx,
        y,
        z: wz,
        scale,
        scaleY: 0.86 + rand(i, 26.4) * 0.32,
        rotY: rand(i, 24.7) * Math.PI * 2,
        colorT: rand(i, 27.1)
      });
    }

    for (const [spId, list] of vegBuckets.entries()) {
      if (list.length > 0) {
        buildInstancedVegetation(chunkGroup, spId, list, { offsetX: cx, offsetZ: cz });
      }
    }
  }
}

function _buildWaterfallCliffRocks(parent, waterfalls, colliders = null) {
  if (!waterfalls || waterfalls.length === 0) return;

  const dryInstances = [];
  const wetInstances = [];

  const pushRock = (list, x, y, z, sx, sy, sz, rotY, addCollider = true) => {
    list.push({ x, y, z, sx, sy, sz, rotY });
    if (addCollider && colliders) {
      colliders.push(new THREE.Box3(
        new THREE.Vector3(x - sx * 0.72, y - sy * 0.75, z - sz * 0.72),
        new THREE.Vector3(x + sx * 0.72, y + sy * 0.78, z + sz * 0.72)
      ));
    }
  };

  for (let wIdx = 0; wIdx < waterfalls.length; wIdx++) {
    const wf = waterfalls[wIdx];
    const lipX = wf.lipX ?? wf.x;
    const lipZ = wf.lipZ ?? wf.z;
    const upperY = wf.upperY ?? wf.elevation;
    const lowerY = wf.lowerY ?? (upperY - (wf.dropMeters || 8));
    const cliffH = Math.max(4.0, upperY - lowerY);
    const lipHW = wf.halfWidth ?? 8.0;
    const fThrow = wf.forwardThrow ?? 6.0;
    const dirX = wf.flowDirX ?? 0;
    const dirZ = wf.flowDirZ ?? 1;
    const dLen = Math.hypot(dirX, dirZ) || 1.0;
    const fx = dirX / dLen;
    const fz = dirZ / dLen;
    const px = -fz;
    const pz = fx;

    const placeLocal = (list, across, along, y, sx, sy, sz, rotY) => {
      pushRock(list, lipX + px * across + fx * along, y, lipZ + pz * across + fz * along, sx, sy, sz, rotY);
    };

    // 1. Dark wet rock cliff wall tucked right behind the falling water curtain (scales with full river width!)
    const wallCols = Math.max(7, Math.min(18, Math.round(lipHW * 0.85)));
    for (let i = 0; i < wallCols; i++) {
      const u = (i / (wallCols - 1)) * 2 - 1;
      const across = u * (lipHW + 1.4);
      const along = 0.6 + (1 - u * u) * 0.7;
      const hScale = cliffH * 0.62 + hash2(i + wIdx * 17, 51.3) * 1.4;
      placeLocal(
        wetInstances,
        across,
        along,
        lowerY + cliffH * 0.44 - 0.5,
        2.9 + hash2(i + wIdx * 17, 52.1) * 1.4,
        hScale,
        2.6,
        hash2(i + wIdx * 17, 53.7) * 3.1
      );
    }

    // 2. Dramatic flanking cliff outcrops & ledges on both sides of the cascade
    const flankScale = Math.min(2.2, 0.85 + cliffH * 0.04);
    for (const side of [-1, 1]) {
      const edgeA = side * (lipHW + 2.8);
      placeLocal(dryInstances, edgeA, -0.5, upperY - 1.4, 4.6 * flankScale, Math.max(4.8, cliffH * 0.55), 4.2 * flankScale, side * 0.8);
      placeLocal(dryInstances, edgeA + side * 4.0, 0.8, upperY - 0.6, 5.2 * flankScale, Math.max(5.4, cliffH * 0.65), 4.8 * flankScale, side * 1.6);
      placeLocal(wetInstances, edgeA - side * 0.8, fThrow * 0.65, lowerY + cliffH * 0.3, 3.4 * flankScale, cliffH * 0.42, 3.2 * flankScale, side * 2.1);
      placeLocal(dryInstances, side * (lipHW + 5.2), fThrow + 2.0, lowerY + 0.8, 3.1, 2.2, 2.8, side * 1.2);
      placeLocal(dryInstances, side * (lipHW + 6.4), fThrow + 7.5, lowerY + 0.4, 2.6, 1.7, 2.4, side * 2.6);
    }

    // 3. Wet splash-zone boulders peeking out at the plunge impact base
    placeLocal(wetInstances, -lipHW + 1.4, fThrow + 1.2, lowerY + 0.4, 2.1, 1.4, 1.9, 0.7);
    placeLocal(wetInstances, lipHW - 1.4, fThrow + 1.4, lowerY + 0.45, 2.2, 1.5, 2.0, 2.2);
  }

  const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const cliffMat = new THREE.MeshStandardMaterial({ color: 0x5c574f, roughness: 0.94, flatShading: true });
  const wetCliffMat = new THREE.MeshStandardMaterial({ color: 0x424440, roughness: 0.58, flatShading: true });

  const dummy = new THREE.Object3D();
  const buildPool = (list, mat) => {
    if (list.length === 0) return;
    const mesh = new THREE.InstancedMesh(rockGeo, mat, list.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(r.rotY * 0.25, r.rotY, r.rotY * 0.15);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    parent.add(mesh);
  };

  buildPool(dryInstances, cliffMat);
  buildPool(wetInstances, wetCliffMat);
}

function disposeChunkGroup(group) {
  group.traverse((obj) => {
    if (obj.isInstancedMesh) {
      obj.dispose();
    } else if (obj.isMesh) {
      if (obj.geometry && !obj.userData.sharedGeo) {
        obj.geometry.dispose();
      }
    }
  });
}

export function createTerrainStreamer(scene, staticColliders = null) {
  ensureSharedChunkAssets();
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const mw = getMacroWorld();
  _buildWaterfallCliffRocks(rootGroup, mw.waterfalls, staticColliders);

  const activeChunks = new Map();

  function chunkKey(ix, iz) {
    return `${ix},${iz}`;
  }

  function desiredLodForDist(chebDist) {
    if (chebDist <= 1) return 0;
    if (chebDist <= 4) return 1;
    return 2;
  }

  function buildChunk(ix, iz, lod) {
    const cx = (ix + 0.5) * CHUNK_SIZE;
    const cz = (iz + 0.5) * CHUNK_SIZE;
    const segs = lod === 0 ? 32 : lod === 1 ? 16 : 8;
    const addSkirt = lod >= 1;

    const group = new THREE.Group();
    group.position.set(cx, 0, cz);

    const terrainGeo = buildChunkTerrainGeometry(cx, cz, segs, addSkirt);
    const terrainMesh = new THREE.Mesh(terrainGeo, _sharedTerrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    const localColliders = [];
    populateChunkProps(group, cx, cz, lod, localColliders);

    rootGroup.add(group);
    return { ix, iz, cx, cz, lod, group, colliders: localColliders };
  }

  let lastPIx = NaN;
  let lastPIz = NaN;
  let hasPendingBuilds = true;

  function update(playerPos, { burstImmediate = false } = {}) {
    const pIx = Math.floor(playerPos.x / CHUNK_SIZE);
    const pIz = Math.floor(playerPos.z / CHUNK_SIZE);
    if (!burstImmediate && !hasPendingBuilds && pIx === lastPIx && pIz === lastPIz) {
      return;
    }
    lastPIx = pIx;
    lastPIz = pIz;
    const bounds = mw.bounds;

    const needed = new Set();
    const buildQueue = [];

    for (let dz = -VIEW_CHUNKS; dz <= VIEW_CHUNKS; dz++) {
      for (let dx = -VIEW_CHUNKS; dx <= VIEW_CHUNKS; dx++) {
        const distSq = dx * dx + dz * dz;
        if (distSq > VIEW_CHUNKS * VIEW_CHUNKS + 4) continue;
        const ix = pIx + dx;
        const iz = pIz + dz;
        const cx = (ix + 0.5) * CHUNK_SIZE;
        const cz = (iz + 0.5) * CHUNK_SIZE;
        if (cx < bounds.minX - 256 || cx > bounds.maxX + 512 || cz < bounds.minZ - 256 || cz > bounds.maxZ + 256) {
          continue;
        }

        const key = chunkKey(ix, iz);
        needed.add(key);
        const cheb = Math.max(Math.abs(dx), Math.abs(dz));
        const targetLod = desiredLodForDist(cheb);

        const existing = activeChunks.get(key);
        if (!existing || existing.lod !== targetLod) {
          buildQueue.push({ key, ix, iz, targetLod, distSq });
        }
      }
    }

    for (const [key, chunk] of activeChunks.entries()) {
      if (!needed.has(key)) {
        rootGroup.remove(chunk.group);
        disposeChunkGroup(chunk.group);
        activeChunks.delete(key);
      }
    }

    if (buildQueue.length > 0) {
      buildQueue.sort((a, b) => a.distSq - b.distSq);
      const budget = burstImmediate ? 28 : MAX_CHUNKS_PER_FRAME;
      const count = Math.min(budget, buildQueue.length);
      for (let i = 0; i < count; i++) {
        const item = buildQueue[i];
        const prev = activeChunks.get(item.key);
        if (prev) {
          rootGroup.remove(prev.group);
          disposeChunkGroup(prev.group);
        }
        activeChunks.set(item.key, buildChunk(item.ix, item.iz, item.targetLod));
      }
      hasPendingBuilds = buildQueue.length > count;
    } else {
      hasPendingBuilds = false;
    }
  }

  function getNearbyColliders(x, z, out = []) {
    out.length = 0;
    const pIx = Math.floor(x / CHUNK_SIZE);
    const pIz = Math.floor(z / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = activeChunks.get(chunkKey(pIx + dx, pIz + dz));
        if (!c || c.colliders.length === 0) continue;
        for (let i = 0; i < c.colliders.length; i++) {
          out.push(c.colliders[i]);
        }
      }
    }
    return out;
  }

  return {
    group: rootGroup,
    update,
    getNearbyColliders,
    getChunkCount: () => activeChunks.size
  };
}

export function buildEasternTerrain(scene, colliders = null) {
  const streamer = createTerrainStreamer(scene, colliders);
  const sp = WORLD_CONFIG.settlements.portMerrick.spawn;
  streamer.update(new THREE.Vector3(sp.x, 0, sp.z), { burstImmediate: true });
  return streamer;
}
