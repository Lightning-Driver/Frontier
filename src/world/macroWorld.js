// Deterministic 40 km x 25 km Macro Frontier Topography, Biomes, Sub-biomes, Lakes, Rivers, Waterfalls,
// Grand Canyon-style Gorge, Native American Territories & Settlements, and Exploration Landmarks
// Coordinate system matches the 3D world:
//   +X = East (Atlantic Ocean), -X = West (Mountain Mining Ridges)
//   -Z = North (top of map),    +Z = South (bottom of map)
// World bounds: X in [-37000, +3000] (40 km), Z in [-12500, +12500] (25 km)

export const MACRO_WORLD_BOUNDS = {
  minX: -37000,
  maxX: 3000,
  minZ: -12500,
  maxZ: 12500,
  width: 40000,
  depth: 25000
};

export const DEFAULT_WORLD_SEED = 1865;

export const BIOMES = {
  ocean: {
    id: 'ocean',
    name: 'Atlantic Ocean',
    shortName: 'Atlantic',
    color: [34, 82, 108],
    highColor: [56, 114, 134],
    swatch: '#2a5f7a',
    description: 'Deep coastal waters & eastern shipping lanes.'
  },
  easternSeaboard: {
    id: 'easternSeaboard',
    name: 'Eastern Seaboard',
    shortName: 'Seaboard',
    color: [96, 124, 68],
    highColor: [124, 140, 80],
    swatch: '#607c44',
    description: 'Coastal harbors, sheltered estuaries, and settled farmlands.'
  },
  rollingBorderlands: {
    id: 'rollingBorderlands',
    name: 'Rolling Borderlands',
    shortName: 'Borderlands',
    color: [116, 134, 74],
    highColor: [142, 142, 88],
    swatch: '#78884d',
    description: 'Appalachian-style foothills, mixed oak groves, and railheads.'
  },
  denseForest: {
    id: 'denseForest',
    name: 'Northern Timberlands',
    shortName: 'Timberlands',
    color: [52, 88, 54],
    highColor: [74, 108, 66],
    swatch: '#3a603a',
    description: 'Dense old-growth pine & spruce forests, glacial lakes, and logging valleys.'
  },
  greatPlains: {
    id: 'greatPlains',
    name: 'Great Plains',
    shortName: 'Great Plains',
    color: [170, 154, 92],
    highColor: [192, 170, 108],
    swatch: '#b29e60',
    description: 'Vast windswept grasslands, meandering rivers, and long horizons.'
  },
  redRockMesas: {
    id: 'redRockMesas',
    name: 'Red-Rock Mesas & Badlands',
    shortName: 'Badlands',
    color: [184, 110, 70],
    highColor: [208, 138, 88],
    swatch: '#c0764a',
    description: 'Terraced flat-topped mesas, sheer red canyons, and arid washes.'
  },
  mountainRidges: {
    id: 'mountainRidges',
    name: 'Mountain Mining Ridges',
    shortName: 'Mountains',
    color: [118, 112, 104],
    highColor: [216, 212, 204],
    swatch: '#8b857c',
    description: 'Craggy alpine peaks, gold-bearing headwaters, and steep passes.'
  }
};

export const BIOME_ORDER = [
  BIOMES.easternSeaboard,
  BIOMES.rollingBorderlands,
  BIOMES.denseForest,
  BIOMES.greatPlains,
  BIOMES.redRockMesas,
  BIOMES.mountainRidges,
  BIOMES.ocean
];

// --- Fast deterministic noise utilities ---
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2(ix, iz, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, seed, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return val / norm;
}

function ridgedFbm(x, z, seed, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = valueNoise2D(x * freq, z * freq, seed + i * 53);
    n = 1.0 - Math.abs(n * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.8, 0.25, 1.0);
    val += n * amp;
    norm += amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return val / norm;
}

function terraceHeight(h, stepMeters, sharpness = 0.72) {
  const scaled = h / stepMeters;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  const ramp = smoothstep(0.15, 0.15 + (1 - sharpness) * 0.6, frac);
  return (base + ramp) * stepMeters;
}

// Minimum distance from point (px, pz) to a polyline of [x, z] points
function distToPolyline(px, pz, pts) {
  let minD = Infinity;
  let bestT = 0;
  const totalSegs = pts.length - 1;
  for (let i = 0; i < totalSegs; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz + 1e-6;
    const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
    const dx = px - (ax + vx * t);
    const dz = pz - (az + vz * t);
    const d = Math.hypot(dx, dz);
    if (d < minD) {
      minD = d;
      bestT = (i + t) / totalSegs;
    }
  }
  return { dist: minD, u: bestT };
}

// --- Macro World Sampler Factory ---
export function createMacroWorld(seed = DEFAULT_WORLD_SEED) {
  const s1 = seed | 0;
  const s2 = (seed * 1664525 + 1013904223) | 0;
  const s3 = (seed * 22695477 + 1) | 0;

  // Atlantic coastline X(z): anchors Port Merrick near x = 315 at z = 0 & straight seawall at Cape Halcyon (z = -7400)
  function getCoastlineX(z) {
    if (Math.abs(z) <= 82) return 315;
    const harborTransition = smoothstep(82, 260, Math.abs(z));
    const portPin = Math.exp(-(z * z) / (2 * 1800 * 1800));
    const n1 = (fbm(z * 0.00018 + 4.1, 1.7, s1, 3) - 0.5) * 3200;
    const n2 = Math.sin(z * 0.00032 + 0.4) * 950;
    const bay = Math.cos(z * 0.00055 - 1.1) * 520;
    const naturalX = 315 + n1 + n2 + bay;
    const coastCurve = lerp(naturalX, 315, portPin * 0.96);
    const localCurve = Math.sin(z * 0.014) * 18 + Math.cos(z * 0.007) * 10;
    let res = lerp(315 + localCurve * harborTransition, coastCurve, smoothstep(140, 620, Math.abs(z)));
    // Straighten Cape Halcyon harbor front (|z + 7400| <= 86) so its seawall & piers align cleanly
    const capeDist = Math.abs(z + 7400);
    if (capeDist < 190) {
      const capeRef = 315 + (fbm(-7400 * 0.00018 + 4.1, 1.7, s1, 3) - 0.5) * 3200 + Math.sin(-7400 * 0.00032 + 0.4) * 950 + Math.cos(-7400 * 0.00055 - 1.1) * 520;
      const capeT = 1.0 - smoothstep(86, 190, capeDist);
      res = lerp(res, capeRef, capeT);
    }
    return res;
  }

  // Grand Canyon-inspired Red-Rock Chasm ("Scarlet Gorge") winding through the Mesas & Badlands
  const greatCanyon = {
    id: 'scarlet_gorge',
    name: 'Scarlet Gorge',
    subtitle: 'Great Red-Rock Chasm',
    rimHalfWidth: 780,
    floorHalfWidth: 165,
    depthMeters: 118,
    waypoints: [
      [-28800, 3400],
      [-26900, 4450],
      [-25600, 3250],
      [-23900, 4650],
      [-22100, 3800],
      [-20400, 5200],
      [-18800, 4800]
    ]
  };

  // Hidden Waterfall Valley ("Emerald Veil Valley") tucked in the northwestern mountain-forest transition
  const hiddenValley = {
    id: 'emerald_veil_valley',
    name: 'Emerald Veil Valley',
    cx: -26400,
    cz: -4600,
    rx: 1350,
    rz: 980,
    depthMeters: 82
  };

  // Compute smooth normalized weights for all 6 terrestrial biomes (2D North-South + East-West layout)
  function getBiomeWeights(x, z) {
    const coastX = getCoastlineX(z);
    const inlandDist = coastX - x;

    const warpX = (fbm(x * 0.000085 + 2.3, z * 0.000085 - 1.4, s2, 3) - 0.5) * 5200;
    const warpZ = (fbm(x * 0.00009 - 5.1, z * 0.00009 + 3.2, s3, 3) - 0.5) * 4400;
    const effInland = inlandDist + warpX;
    const effZ = z + warpZ;

    const northFactor = 1.0 - smoothstep(-6500, 1200, effZ);
    const southFactor = smoothstep(-2800, 7200, effZ);

    const wSeaboard = 1.0 - smoothstep(2600, 5600, effInland);

    const wBorderlands =
      smoothstep(2400, 5400, effInland) *
      (1.0 - smoothstep(9500, 14200, effInland)) *
      lerp(0.65, 1.15, southFactor);

    const forestBand =
      smoothstep(3200, 6800, effInland) *
      (1.0 - smoothstep(22500, 28500, effInland)) *
      northFactor *
      1.45;
    const southernWoodlandPocket =
      Math.exp(-((effInland - 8200) * (effInland - 8200)) / (2 * 2600 * 2600) - ((effZ - 6400) * (effZ - 6400)) / (2 * 2400 * 2400)) *
      0.85;
    const wForest = forestBand + southernWoodlandPocket;

    const plainsWestEdge = lerp(23500, 19500, southFactor);
    const wPlains =
      smoothstep(9400, 13800, effInland) *
      (1.0 - smoothstep(plainsWestEdge - 2600, plainsWestEdge + 2600, effInland)) *
      lerp(0.55, 1.2, smoothstep(-6500, 2500, effZ));

    const mesaEastEdge = lerp(23000, 17800, southFactor);
    const mesaWestEdge = lerp(29000, 35800, southFactor);
    const wMesas =
      smoothstep(mesaEastEdge - 2400, mesaEastEdge + 2400, effInland) *
      (1.0 - smoothstep(mesaWestEdge - 2600, mesaWestEdge + 2600, effInland)) *
      lerp(0.45, 1.38, southFactor);

    const mtnEastEdge = lerp(24800, 32600, southFactor);
    const wMountains =
      smoothstep(mtnEastEdge - 2800, mtnEastEdge + 2400, effInland) *
      lerp(1.25, 0.85, southFactor);

    const sum = wSeaboard + wBorderlands + wForest + wPlains + wMesas + wMountains + 1e-6;
    return {
      inlandDist,
      coastX,
      seaboard: wSeaboard / sum,
      borderlands: wBorderlands / sum,
      forest: wForest / sum,
      plains: wPlains / sum,
      mesas: wMesas / sum,
      mountains: wMountains / sum
    };
  }

  // Raw geological elevation including Scarlet Gorge canyon & Emerald Veil hidden valley
  function getBaseElevation(x, z, weights = null) {
    const w = weights || getBiomeWeights(x, z);

    if (w.inlandDist < -200) {
      const seaDepth = smoothstep(-200, -3200, w.inlandDist);
      const shelfNoise = (fbm(x * 0.0005, z * 0.0005, s1, 3) - 0.5) * 12;
      return -4 - seaDepth * 62 + shelfNoise * seaDepth;
    }

    const coastalRamp = smoothstep(-180, 900, w.inlandDist);

    const hSeaboard =
      6 +
      fbm(x * 0.00045 + 1.2, z * 0.00045 - 0.8, s1, 4) * 34 +
      fbm(x * 0.0014, z * 0.0014, s2, 3) * 10;

    const borderRidge = ridgedFbm(x * 0.00022 + 3.1, z * 0.00026 - 2.2, s2, 3);
    const hBorderlands =
      26 +
      fbm(x * 0.00032, z * 0.00032, s1, 4) * 46 +
      borderRidge * 54;

    const forestRidge = fbm(x * 0.00028 - 1.9, z * 0.00028 + 5.1, s3, 4);
    const hForest =
      36 +
      forestRidge * 74 +
      ridgedFbm(x * 0.0002 + 0.7, z * 0.0002 - 1.2, s1, 3) * 36;

    const plainsSwell = fbm(x * 0.00014 + 8.4, z * 0.00014 + 2.1, s1, 3);
    const plainsDetail = fbm(x * 0.0006, z * 0.0006, s3, 3);
    const hPlains = 52 + plainsSwell * 48 + plainsDetail * 14;

    const mesaMacro = fbm(x * 0.00024 - 4.2, z * 0.00024 + 6.7, s2, 4);
    const mesaRaw = 75 + mesaMacro * 185;
    const hMesas = terraceHeight(mesaRaw, 38, 0.78) + (fbm(x * 0.0012, z * 0.0012, s3, 2) - 0.5) * 8;

    const mtnRidges = ridgedFbm(x * 0.00019 + 1.5, z * 0.00021 - 3.3, s3, 5);
    const mtnBase = fbm(x * 0.00012 - 2.7, z * 0.00012 + 4.4, s1, 3);
    const hMountains = 135 + mtnBase * 110 + Math.pow(mtnRidges, 1.25) * 245;

    let h =
      hSeaboard * w.seaboard +
      hBorderlands * w.borderlands +
      hForest * w.forest +
      hPlains * w.plains +
      hMesas * w.mesas +
      hMountains * w.mountains;

    h = lerp(-8, h, coastalRamp);

    // 1. Carve Scarlet Gorge (Grand Canyon-style terraced chasm in the Red-Rock Mesas)
    // Opens out downhill at its eastern mouth (u -> 1) into Rio Colorado Wash so the river flows strictly downhill
    if (x > -30400 && x < -15800 && z > 1800 && z < 6800) {
      const { dist, u } = distToPolyline(x, z, greatCanyon.waypoints);
      const wallNoise = (fbm(x * 0.0014 + 2.1, z * 0.0014 - 3.4, s3, 3) - 0.5) * 260;
      const effDist = dist + wallNoise;
      // Western headwall (u=0) plunges quickly; eastern mouth (u=1) tapers down cleanly to the lower plains valley
      const headOpen = smoothstep(0.0, 0.14, u);
      const mouthFade = 1.0 - smoothstep(0.76, 1.0, u) * 0.58;
      const activeDepth = greatCanyon.depthMeters * headOpen * mouthFade;

      if (effDist < greatCanyon.rimHalfWidth * 1.45 && activeDepth > 1) {
        const rimT = 1.0 - smoothstep(greatCanyon.floorHalfWidth, greatCanyon.rimHalfWidth * 1.25, effDist);
        const innerT = 1.0 - smoothstep(greatCanyon.floorHalfWidth * 0.55, greatCanyon.rimHalfWidth * 0.52, effDist);
        const terracedCut = rimT * 0.48 + innerT * 0.52;
        const rimBoost =
          Math.exp(-Math.pow((effDist - greatCanyon.rimHalfWidth * 1.15) / 260, 2)) * 22 * headOpen * (1.0 - smoothstep(0.72, 0.98, u));
        // Floor slopes strictly downhill from West (~88m) to East (~38m) where it meets Rio Colorado Wash
        const targetFloor = lerp(86, 38, clamp(u, 0, 1));
        const carved = h + rimBoost - terracedCut * activeDepth;
        h = lerp(carved, Math.min(carved, targetFloor), innerT * headOpen * 0.75);
      }
    }

    // 2. Carve Emerald Veil Valley (secluded bowl ringed by high cliffs & fed by waterfalls)
    const vdx = (x - hiddenValley.cx) / hiddenValley.rx;
    const vdz = (z - hiddenValley.cz) / hiddenValley.rz;
    const vr = Math.hypot(vdx, vdz);
    if (vr < 1.9) {
      const vNoise = (fbm(x * 0.0011 - 1.3, z * 0.0011 + 4.1, s2, 3) - 0.5) * 0.28;
      const effVr = vr + vNoise;
      const bowl = 1.0 - smoothstep(0.45, 1.12, effVr);
      const rimWall = Math.exp(-Math.pow((effVr - 1.22) / 0.24, 2)) * 42;
      h = Math.max(46, h + rimWall - bowl * hiddenValley.depthMeters);
    }

    // Keep Port Merrick & Eastern showcase corridor gentle right around (0..315, 0)
    const eastCorridor = Math.exp(-((x - 80) * (x - 80)) / (2 * 650 * 650) - (z * z) / (2 * 520 * 520));
    h = lerp(h, 6, eastCorridor * 0.75);

    return h;
  }

  function getSubBiome(x, z, weights, elevation) {
    if (elevation <= 0.2 && weights.inlandDist < 120) {
      return { label: 'Open Coastal Waters', treeDensity: 0 };
    }
    const moisture = fbm(x * 0.00035 + 11.2, z * 0.00035 - 7.4, s2, 3);
    const canopyPatch = fbm(x * 0.0009 - 3.3, z * 0.0009 + 2.8, s3, 2);

    let density =
      weights.seaboard * lerp(0.32, 0.62, moisture) +
      weights.borderlands * lerp(0.42, 0.74, moisture) +
      weights.forest * lerp(0.76, 0.98, canopyPatch) +
      weights.plains * lerp(0.03, 0.22, moisture) +
      weights.mesas * lerp(0.01, 0.1, moisture) +
      weights.mountains * lerp(0.18, 0.62, moisture);

    if (elevation > 265) {
      density *= 1.0 - smoothstep(265, 360, elevation);
    }
    density = clamp(density, 0, 1);

    let label = 'Mixed Frontier';
    if (weights.forest > 0.42) {
      label = canopyPatch > 0.52 ? 'Old-Growth Pine & Spruce' : 'Birch-Pine Glades';
    } else if (weights.mountains > 0.42) {
      label = elevation > 280 ? 'Alpine Crags & Scree' : 'Subalpine Timberline';
    } else if (weights.mesas > 0.42) {
      label = moisture > 0.55 ? 'Canyon Scrub & Arroyo' : 'Sunbaked Mesa Flats';
    } else if (weights.plains > 0.42) {
      label = moisture > 0.56 ? 'Oak Savanna & Tallgrass' : 'Open Shortgrass Prairie';
    } else if (weights.borderlands > 0.42) {
      label = canopyPatch > 0.5 ? 'Dense Oak-Hickory Woods' : 'Rolling Pasture & Groves';
    } else {
      label = weights.inlandDist < 450 ? 'Coastal Saltmarsh & Dunes' : 'Coastal Pine-Oak Belt';
    }

    return { label, treeDensity: density, moisture, canopyPatch };
  }

  // --- Natural Lakes & Reservoirs ---
  function buildLakes() {
    const specs = [
      {
        id: 'lake_timberline',
        name: 'Lake Timberline',
        cx: -11800,
        cz: -7400,
        rx: 1350,
        rz: 920,
        angle: -0.35,
        depth: 18,
        kind: 'Glacial Forest Lake'
      },
      {
        id: 'silver_tarn',
        name: 'Silverwater Tarn',
        cx: -30600,
        cz: -7200,
        rx: 820,
        rz: 620,
        angle: 0.42,
        depth: 22,
        kind: 'Alpine Glacial Lake'
      },
      {
        id: 'emerald_pool',
        name: 'Emerald Veil Pool',
        cx: hiddenValley.cx,
        cz: hiddenValley.cz,
        rx: 560,
        rz: 420,
        angle: -0.2,
        depth: 16,
        kind: 'Hidden Waterfall Basin'
      },
      {
        id: 'clearwater_lake',
        name: 'Clearwater Basin',
        cx: -5400,
        cz: 4200,
        rx: 1120,
        rz: 760,
        angle: 0.22,
        depth: 14,
        kind: 'Borderland Valley Lake'
      },
      {
        id: 'redwater_oxbow',
        name: 'Redwater Lake',
        cx: -17800,
        cz: -2350,
        rx: 960,
        rz: 580,
        angle: -0.18,
        depth: 12,
        kind: 'Plains River Lake'
      },
      {
        id: 'mirage_oasis',
        name: 'Canyon Mirror Lake',
        cx: -23200,
        cz: 7100,
        rx: 760,
        rz: 520,
        angle: 0.5,
        depth: 15,
        kind: 'Canyon Oasis Basin'
      },
      {
        id: 'merrick_loch',
        name: 'Alder Pond',
        cx: -1050,
        cz: -1050,
        rx: 460,
        rz: 340,
        angle: -0.25,
        depth: 10,
        kind: 'Coastal Forest Lake'
      }
    ];

    return specs.map((spec, idx) => {
      let minRim = Infinity;
      for (let a = 0; a < 12; a++) {
        const theta = (a / 12) * Math.PI * 2;
        const sx = spec.cx + Math.cos(theta) * spec.rx * 1.1;
        const sz = spec.cz + Math.sin(theta) * spec.rz * 1.1;
        minRim = Math.min(minRim, getBaseElevation(sx, sz));
      }
      const centerY = getBaseElevation(spec.cx, spec.cz);
      const waterY = Math.max(2.0, Math.min(centerY, minRim) - 1.5);
      return {
        ...spec,
        seedOffset: idx * 17.3,
        waterY
      };
    });
  }

  const lakes = buildLakes();

  function getLakeFactor(x, z, lake) {
    const dx = x - lake.cx;
    const dz = z - lake.cz;
    const cosA = Math.cos(lake.angle);
    const sinA = Math.sin(lake.angle);
    const lx = (dx * cosA + dz * sinA) / lake.rx;
    const lz = (-dx * sinA + dz * cosA) / lake.rz;
    const r = Math.hypot(lx, lz);
    if (r > 1.85) return { inside: false, normDist: r };
    const wobble = (fbm(x * 0.0012 + lake.seedOffset, z * 0.0012 - lake.seedOffset, s2, 3) - 0.5) * 0.42;
    const effR = r + wobble;
    return { inside: effR <= 1.0, normDist: effR };
  }

  // --- River & Waterfall Generation (Diverse profiles, clean lake merging, exact river confluences & unified Port Merrick Eastern River) ---
  function buildRivers() {
    // Helper matching Port Merrick's exact bridge & waterfall meander for z in [-380, +380]
    const portEasternCenterX = (z) => 62 + Math.sin(z * 0.017) * 14 + Math.cos(z * 0.0085) * 8;
    const portEasternWaterY = (z) => {
      const base = -0.92 - z * 0.0011;
      const fallStep = 1.0 - smoothstep(-177.2, -172.2, z);
      return base + fallStep * 7.5;
    };

    // Mainstem rivers FIRST, then tributaries SECOND so confluences snap to exact parent (x, z, waterY)!
    const riverSpecs = [
      {
        id: 'redwater_river',
        name: 'Redwater River',
        widthMeters: 165,
        depthMeters: 18,
        minHalfW: 11.5,
        maxHalfW: 38.0, // Mighty 76m-wide frontier river downstream!
        minDepth: 2.8,
        maxDepth: 7.8,
        baseSpeed: 1.55,
        murkiness: 0.22,
        waterColor: 0x2f687a,
        shallowColor: 0x4c8284,
        waypoints: [
          [-34600, -6800],
          [-29200, -4400],
          [-26400, -4600], // Emerald Veil Pool
          [-22800, -2400],
          [-17800, -2350], // Redwater Lake
          [-12800, -1750],
          [-7400, -1350],
          [-2600, -2000],
          [getCoastlineX(-2400) + 40, -2400]
        ]
      },
      {
        id: 'canyon_rio',
        name: 'Rio Colorado Wash',
        widthMeters: 145,
        depthMeters: 22,
        minHalfW: 12.0,
        maxHalfW: 32.0, // Broad, deep 64m-wide southern river
        minDepth: 3.0,
        maxDepth: 7.2,
        baseSpeed: 1.8,
        murkiness: 0.28,
        waterColor: 0x356870,
        shallowColor: 0x5c847c,
        waypoints: [
          [-33200, 6900],
          [-27400, 5600],
          [-23200, 7100], // Canyon Mirror Lake
          [-16800, 4900],
          [-10200, 5100],
          [-5400, 4200],  // Clearwater Basin
          [-1800, 4400],
          [getCoastlineX(4600) + 40, 4600]
        ]
      },
      {
        id: 'eastern_river',
        name: 'Eastern River',
        widthMeters: 88,
        depthMeters: 12,
        minHalfW: 8.5,
        maxHalfW: 20.0, // Medium coastal river passing seamlessly beneath Port Merrick's bridges (never crosses Redwater or Rio!)
        minDepth: 2.6,
        maxDepth: 5.6,
        baseSpeed: 0.95,
        murkiness: 0.16,
        waterColor: 0x366d7c,
        shallowColor: 0x52827e,
        waypoints: [
          [-2400, -1980], // Forks cleanly off Redwater River (no longer starts from nowhere!)
          [-1050, -1050], // Alder Pond
          [-260, -680],
          [portEasternCenterX(-420), -420],
          [portEasternCenterX(-177.2), -177.2], // Merrick Highland Falls upper lip
          [portEasternCenterX(-172.0), -172.0], // Merrick Highland Falls plunge base
          [portEasternCenterX(0), 0],           // Port Merrick Stone Arch Bridge
          [portEasternCenterX(420), 420],
          [160, 1450],
          [getCoastlineX(2400) + 40, 2400]      // Empties cleanly into Atlantic north of Rio Colorado Wash
        ],
        startsFromRiverId: 'redwater_river'
      },
      // --- Tributaries (snapped cleanly to exact parent confluence point & elevation) ---
      {
        id: 'scarlet_creek',
        name: 'Scarlet Gorge River',
        widthMeters: 112,
        depthMeters: 18,
        isTributary: true,
        parentRiverId: 'canyon_rio',
        minHalfW: 10.5,
        maxHalfW: 18.5, // Fast, turbulent canyon rapids
        minDepth: 3.4,
        maxDepth: 5.4,
        baseSpeed: 2.65,
        murkiness: 0.24,
        waterColor: 0x386c74,
        shallowColor: 0x628c82,
        waypoints: [
          [-28800, 3400],
          [-26900, 4450],
          [-25600, 3250],
          [-23900, 4650],
          [-22100, 3800],
          [-20400, 5200],
          [-16800, 4900]
        ]
      },
      {
        id: 'silver_fork',
        name: 'Silverpeak Fork',
        widthMeters: 86,
        depthMeters: 10,
        isTributary: true,
        parentRiverId: 'redwater_river',
        minHalfW: 7.0,
        maxHalfW: 13.5, // Narrow, crystal-clear swift alpine rapids
        minDepth: 2.0,
        maxDepth: 3.6,
        baseSpeed: 2.45,
        murkiness: 0.05,
        waterColor: 0x2a7690,
        shallowColor: 0x62b4be,
        waypoints: [
          [-30600, -7200], // Silverwater Tarn
          [-24800, -7800],
          [-19600, -4900],
          [-17800, -2350]  // Joins Redwater Lake / Redwater River
        ]
      },
      {
        id: 'timberline_stream',
        name: 'Timberline River',
        widthMeters: 105,
        depthMeters: 14,
        isTributary: true,
        parentRiverId: 'redwater_river',
        minHalfW: 12.0,
        maxHalfW: 23.0, // Broad, calm, deep old-growth forest logging river
        minDepth: 3.6,
        maxDepth: 6.0,
        baseSpeed: 1.1,
        murkiness: 0.10,
        waterColor: 0x265c66,
        shallowColor: 0x487f82,
        waypoints: [
          [-15600, -9600],
          [-11800, -7400], // Lake Timberline
          [-8400, -4600],
          [-7400, -1350]   // Joins Redwater River
        ]
      }
    ];

    const rivers = [];
    const riverById = new Map();
    const waterfalls = [];

    // Find the exact closest point on a parent river for a tributary confluence
    function findNearestParentPoint(parentRiver, tx, tz) {
      let best = parentRiver.points[0];
      let bestDistSq = Infinity;
      for (let i = 0; i < parentRiver.points.length; i++) {
        const p = parentRiver.points[i];
        const dSq = (p.x - tx) * (p.x - tx) + (p.z - tz) * (p.z - tz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = p;
        }
      }
      return best;
    }

    for (let rIdx = 0; rIdx < riverSpecs.length; rIdx++) {
      const spec = riverSpecs[rIdx];

      // Determine exact snapped start fork (e.g. Eastern River forking off Redwater River)
      let startSourcePoint = null;
      if (spec.startsFromRiverId && riverById.has(spec.startsFromRiverId)) {
        const firstWp = spec.waypoints[0];
        startSourcePoint = findNearestParentPoint(riverById.get(spec.startsFromRiverId), firstWp[0], firstWp[1]);
      }

      // Determine exact snapped junction waypoint if this is a tributary
      let parentTarget = null;
      if (spec.isTributary && spec.parentRiverId && riverById.has(spec.parentRiverId)) {
        const lastWp = spec.waypoints[spec.waypoints.length - 1];
        parentTarget = findNearestParentPoint(riverById.get(spec.parentRiverId), lastWp[0], lastWp[1]);
      }

      const ctrl = spec.waypoints.map((pt, idx) => {
        if (idx === 0 && startSourcePoint) {
          return [startSourcePoint.x, startSourcePoint.z];
        }
        // Keep exact mouth, exact snapped parent confluence, Scarlet Gorge waypoints, and Port Merrick corridor waypoints un-jittered!
        if (idx === spec.waypoints.length - 1) {
          return parentTarget ? [parentTarget.x, parentTarget.z] : [pt[0], pt[1]];
        }
        if (spec.id === 'scarlet_creek') return [pt[0], pt[1]];
        if (spec.id === 'eastern_river' && idx >= 3 && idx <= 7) return [pt[0], pt[1]];
        // Keep lake-crossing waypoints centered cleanly inside their lakes
        for (const lake of lakes) {
          if (Math.hypot(pt[0] - lake.cx, pt[1] - lake.cz) < 250) return [pt[0], pt[1]];
        }
        const jitterX = (hash2(rIdx * 19 + idx, 7, s2) - 0.5) * 750;
        const jitterZ = (hash2(rIdx * 19 + idx, 13, s3) - 0.5) * 850;
        const maxAllowedX = getCoastlineX(pt[1]) - 160;
        return [
          clamp(pt[0] + jitterX, MACRO_WORLD_BOUNDS.minX + 1200, maxAllowedX),
          clamp(pt[1] + jitterZ, MACRO_WORLD_BOUNDS.minZ + 900, MACRO_WORLD_BOUNDS.maxZ - 900)
        ];
      });

      const points = [];
      for (let i = 0; i < ctrl.length - 1; i++) {
        const p0 = ctrl[Math.max(0, i - 1)];
        const p1 = ctrl[i];
        const p2 = ctrl[i + 1];
        const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
        const segLenEst = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        // Higher point density along Port Merrick corridor & lakes for silky-smooth curves & exact shoreline clipping
        const stepsPerSeg =
          spec.id === 'eastern_river' && i === 4
            ? 2 // Exact short 5.2m drop span between waterfall lip (-177.2) and plunge base (-172.0)
            : spec.id === 'eastern_river' && i >= 3 && i <= 6
              ? Math.max(18, Math.round(segLenEst / 14))
              : Math.max(24, Math.min(48, Math.round(segLenEst / 95)));

        for (let s = 0; s <= stepsPerSeg; s++) {
          if (i > 0 && s === 0) continue;
          if (i < ctrl.length - 2 && s === stepsPerSeg) continue;
          const t = s / stepsPerSeg;
          const t2 = t * t;
          const t3 = t2 * t;
          let px =
            0.5 *
            (2 * p1[0] +
              (-p0[0] + p2[0]) * t +
              (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
              (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
          let pz =
            0.5 *
            (2 * p1[1] +
              (-p0[1] + p2[1]) * t +
              (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
              (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);

          const uGlobal = (i + t) / (ctrl.length - 1);

          // Dampen sinuosity near Port Merrick corridor & tributary confluence endpoints so junctions align exactly
          let sinScale = Math.sin(uGlobal * Math.PI);
          if (spec.id === 'eastern_river') {
            sinScale *= smoothstep(400, 900, Math.abs(pz));
          }
          if (spec.isTributary) {
            sinScale *= 1.0 - smoothstep(0.82, 1.0, uGlobal);
          }
          const meanderAmp = spec.id === 'scarlet_creek' ? 35 : 130;
          pz += Math.sin(uGlobal * Math.PI * 12 + rIdx * 2.1) * meanderAmp * sinScale;

          // Lock Port Merrick Eastern River corridor smoothly onto exact bridge/waterfall meander
          if (spec.id === 'eastern_river' && Math.abs(pz) < 620) {
            const lockT = 1.0 - smoothstep(340, 620, Math.abs(pz));
            px = lerp(px, portEasternCenterX(pz), lockT);
          }

          const coastX = getCoastlineX(pz);
          if (!spec.isTributary && px >= coastX + 26) {
            points.push({
              x: coastX + 26,
              z: pz,
              rawY: -1.68,
              waterY: -1.68,
              u: uGlobal,
              width: spec.widthMeters * (0.5 + 0.58 * uGlobal),
              halfWidth: lerp(spec.minHalfW, spec.maxHalfW, uGlobal),
              depth: lerp(spec.minDepth, spec.maxDepth, uGlobal),
              speed: spec.baseSpeed,
              alongMeters: 0,
              inLake: null,
              confluenceFade: 0.0
            });
            break;
          }

          const rawY = getBaseElevation(px, pz);
          // Natural downstream widening + gentle organic bank undulation
          const widthVar = 1.0 + Math.sin(uGlobal * Math.PI * 18 + rIdx) * 0.12;
          let halfWidth = lerp(spec.minHalfW, spec.maxHalfW, Math.pow(uGlobal, 0.85)) * widthVar;
          if (spec.id === 'eastern_river' && Math.abs(pz) < 340) {
            const nearBridge = Math.max(
              1.0 - smoothstep(4, 24, Math.abs(pz)),
              1.0 - smoothstep(4, 22, Math.abs(pz + 56))
            );
            const poolBulge = Math.exp(-Math.pow((pz + 168) / 11, 2)) * 5.2;
            halfWidth = lerp(8.6, 7.6, nearBridge) + poolBulge;
          }

          points.push({
            x: px,
            z: pz,
            rawY,
            waterY: rawY,
            u: uGlobal,
            width: spec.widthMeters * (0.48 + 0.58 * uGlobal),
            halfWidth,
            depth: lerp(spec.minDepth, spec.maxDepth, uGlobal),
            speed: spec.baseSpeed,
            alongMeters: 0,
            inLake: null,
            confluenceFade: 1.0
          });
        }
        if (
          points.length > 0 &&
          !spec.isTributary &&
          points[points.length - 1].x >= getCoastlineX(points[points.length - 1].z) + 24
        ) {
          break;
        }
      }

      // 1. Accumulate exact curve distance (alongMeters) from headwaters to sea/confluence for true downstream flow UVs!
      for (let i = 1; i < points.length; i++) {
        points[i].alongMeters =
          points[i - 1].alongMeters + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      }

      // 2. Monotonic downhill water elevation profile + exact lake surface matching + Port Merrick corridor lock
      let runningMin = startSourcePoint ? startSourcePoint.waterY : points[0].rawY;
      // If Eastern River forks off Redwater River, ensure Alder Pond sits strictly downhill between Redwater fork & Merrick Falls (~6.6m)
      if (spec.id === 'eastern_river' && startSourcePoint) {
        const alder = lakes.find((l) => l.id === 'merrick_loch');
        if (alder) {
          const upperBound = Math.max(10.5, startSourcePoint.waterY - 1.5);
          alder.waterY = clamp(alder.waterY, 8.8, upperBound);
        }
      }
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const coastX = getCoastlineX(p.z);

        // Feather river ribbon cleanly ONLY once it actually enters the Atlantic Ocean water (coastX - 4 -> coastX + 24)
        // so EVERY coastal river visibly reaches all the way into the sea with zero dry gap!
        if (!spec.isTributary && p.x > coastX - 4) {
          p.confluenceFade = Math.min(p.confluenceFade, 1.0 - smoothstep(coastX - 4, coastX + 24, p.x));
        }

        // Check if this point is inside or approaching a lake
        let hitLake = null;
        let hitDist = Infinity;
        for (const lake of lakes) {
          const lf = getLakeFactor(p.x, p.z, lake);
          if (lf.normDist < 1.35 && lf.normDist < hitDist) {
            hitDist = lf.normDist;
            hitLake = lake;
          }
        }
        if (hitLake && hitDist <= 0.98) {
          p.inLake = hitLake.id;
        }

        if (i === 0 && startSourcePoint) {
          p.waterY = startSourcePoint.waterY;
          p.confluenceFade = 0.0; // Feathers seamlessly out of Redwater River fork!
        } else if (i <= 2 && startSourcePoint) {
          p.confluenceFade = i / 2.5;
          runningMin = Math.min(runningMin, p.rawY);
          p.waterY = Math.max(-1.58, runningMin);
        } else if (!spec.isTributary && p.x >= coastX + 4) {
          // Once past the shoreline into ocean water, dip below oceanY (-1.65) so the ocean completely hides the mouth!
          const dipT = smoothstep(coastX + 4, coastX + 24, p.x);
          p.waterY = lerp(-1.58, -1.68, dipT);
          runningMin = Math.min(runningMin, p.waterY);
        } else {
          if (p.rawY < runningMin) {
            runningMin = lerp(runningMin, p.rawY, 0.85);
          } else {
            runningMin = Math.max(-1.58, runningMin - 0.12);
          }
          // Hold inland river water slightly above ocean level (-1.58 vs -1.65) so it NEVER disappears before reaching the sea!
          p.waterY = Math.max(-1.58, runningMin);
        }

        // Smoothly synchronize water level to lake.waterY at lake inlets & outlets
        if (hitLake) {
          const lakeBlend = 1.0 - smoothstep(0.95, 1.35, hitDist);
          if (hitLake.waterY > runningMin + 0.5 && i > 4) {
            hitLake.waterY = runningMin;
          }
          p.waterY = lerp(p.waterY, hitLake.waterY, lakeBlend);
          if (hitDist <= 1.0) {
            runningMin = hitLake.waterY;
          }
        }

        // Seamless Port Merrick Eastern River elevation lock (z in [-360, +360])
        if (spec.id === 'eastern_river' && Math.abs(p.z) < 560) {
          const lockT = 1.0 - smoothstep(320, 560, Math.abs(p.z));
          const targetY = portEasternWaterY(p.z);
          p.waterY = lerp(p.waterY, targetY, lockT);
          if (Math.abs(p.z) <= 320) runningMin = p.waterY;
        }

        // Keep Rio Colorado Wash low enough at the Scarlet Gorge confluence (~-16800, 4900) so Scarlet Gorge flows cleanly into it!
        if (spec.id === 'canyon_rio' && p.x > -18500) {
          const maxValleyY = lerp(32.0, -1.65, smoothstep(-18500, coastX - 24, p.x));
          if (p.waterY > maxValleyY) {
            p.waterY = maxValleyY;
            runningMin = p.waterY;
          }
        }
      }

      // 3. Enforce strict monotonic downhill pass (never flows uphill!)
      for (let i = 1; i < points.length; i++) {
        if (points[i].waterY > points[i - 1].waterY) {
          points[i].waterY = points[i - 1].waterY;
        }
      }

      // 4. For tributaries:
      //    - Scarlet Gorge River stays naturally at the Scarlet Gorge canyon floor level and plunges as a
      //      dramatic WATERFALL into the lower Rio Colorado Wash if higher!
      //    - Other tributaries grade smoothly downhill to exact parentTarget.waterY.
      const detectedFalls = [];
      if (parentTarget) {
        const targetY = parentTarget.waterY;
        const lastIdx = points.length - 1;

        // Backward floor pass: upstream points must never dip below parent river
        let distBack = 0;
        for (let i = lastIdx - 1; i >= 0; i--) {
          distBack += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
          const minAllowedY = targetY + distBack * 0.0005;
          if (points[i].waterY < minAllowedY) {
            points[i].waterY = minAllowedY;
          }
        }

        const approachIdx = Math.max(0, lastIdx - 3);
        const confluenceDrop = points[approachIdx].waterY - targetY;

        if (spec.id === 'scarlet_creek' && confluenceDrop >= 6.0) {
          // Keep Scarlet Gorge River cleanly on its canyon floor right up to the mouth, then drop as a confluence waterfall!
          const lipIdx = Math.max(1, lastIdx - 2);
          const upperY = points[lipIdx].waterY;
          const lowerY = targetY;
          const dirX = parentTarget.x - points[lipIdx - 1].x;
          const dirZ = parentTarget.z - points[lipIdx - 1].z;
          const dLen = Math.hypot(dirX, dirZ) || 1.0;
          const nx = dirX / dLen;
          const nz = dirZ / dLen;
          const fThrow = clamp(6.0 + (upperY - lowerY) * 0.22, 6.5, 13.0);

          points[lipIdx].x = parentTarget.x - nx * (fThrow + 6.0);
          points[lipIdx].z = parentTarget.z - nz * (fThrow + 6.0);
          points[lipIdx].waterY = upperY;
          points[lipIdx].waterfallBreak = true;

          points[lipIdx + 1].x = points[lipIdx].x + nx * fThrow;
          points[lipIdx + 1].z = points[lipIdx].z + nz * fThrow;
          points[lipIdx + 1].waterY = lowerY;
          points[lipIdx + 1].confluenceFade = 0.65;

          points[lastIdx].x = parentTarget.x;
          points[lastIdx].z = parentTarget.z;
          points[lastIdx].waterY = lowerY;
          points[lastIdx].confluenceFade = 0.0;

          detectedFalls.push({
            id: 'scarlet_gorge_confluence_falls',
            riverName: spec.name,
            name: 'Scarlet Mouth Falls',
            x: points[lipIdx].x,
            z: points[lipIdx].z,
            lipX: points[lipIdx].x,
            lipZ: points[lipIdx].z,
            upperY,
            plungeX: points[lipIdx + 1].x,
            plungeZ: points[lipIdx + 1].z,
            lowerY,
            forwardThrow: fThrow,
            halfWidth: points[lipIdx].halfWidth * 1.06,
            dropMeters: Math.round(upperY - lowerY),
            elevation: Math.round(upperY),
            flowDirX: nx,
            flowDirZ: nz
          });
        } else {
          // Smooth downhill approach to exact parent waterY + feathered junction alpha
          points[lastIdx].waterY = targetY;
          const blendSpan = Math.min(12, lastIdx);
          const startApproachY = points[lastIdx - blendSpan].waterY;
          for (let k = 0; k <= blendSpan; k++) {
            const idx = lastIdx - k;
            const u = 1.0 - k / Math.max(1, blendSpan);
            const smooth = u * u * (3 - 2 * u);
            const gradedY = lerp(startApproachY, targetY, smooth);
            points[idx].waterY = Math.min(points[idx].waterY, gradedY);
            if (k <= 2) {
              points[idx].confluenceFade = k / 2.5;
            }
          }
          points[lastIdx].waterY = targetY;
        }

        for (let i = 1; i < points.length; i++) {
          if (points[i].waterY > points[i - 1].waterY) {
            points[i].waterY = points[i - 1].waterY;
          }
        }
      }

      // 5. Detect waterfalls & convert each waterfall into a TRUE crisp vertical cliff step (upperY -> lowerY)
      //    matching the full river width (halfWidth * 1.06) so it links top and bottom cleanly!
      let lastFallIdx = -99;
      for (let i = 3; i < points.length - 5; i++) {
        if (i - lastFallIdx < 16) continue;
        if (points[i].waterfallBreak) continue;
        const pPrev = points[i - 2];
        const pCurr = points[i];
        const pNext = points[i + 2];
        if (pCurr.inLake || pPrev.inLake || pNext.inLake) continue;
        if (spec.id === 'eastern_river' && Math.abs(pCurr.z) < 420) continue;
        const drop = pPrev.waterY - pNext.waterY;
        const dist = Math.hypot(pNext.x - pPrev.x, pNext.z - pPrev.z) + 1e-3;
        const slope = drop / dist;
        if (drop >= 14 && slope >= 0.022 && pCurr.waterY > 4) {
          lastFallIdx = i;
          const upperY = pPrev.waterY;
          const lowerY = pNext.waterY;
          const actualDrop = upperY - lowerY;
          const dirX = (pNext.x - pPrev.x) / dist;
          const dirZ = (pNext.z - pPrev.z) / dist;

          points[i - 1].waterY = upperY;
          points[i].waterY = upperY;
          points[i].waterfallBreak = true;

          const fThrow = clamp(5.5 + actualDrop * 0.22, 6.0, 14.0);
          points[i + 1].x = pCurr.x + dirX * fThrow;
          points[i + 1].z = pCurr.z + dirZ * fThrow;
          points[i + 1].waterY = lowerY;
          points[i + 2].waterY = lowerY;

          detectedFalls.push({
            id: `${spec.id}_fall_${waterfalls.length + detectedFalls.length + 1}`,
            riverName: spec.name,
            name: getWaterfallName(waterfalls.length + detectedFalls.length, spec.name),
            x: pCurr.x,
            z: pCurr.z,
            lipX: pCurr.x,
            lipZ: pCurr.z,
            upperY,
            plungeX: points[i + 1].x,
            plungeZ: points[i + 1].z,
            lowerY,
            forwardThrow: fThrow,
            halfWidth: pCurr.halfWidth * 1.06, // Full river width — never narrow!
            dropMeters: Math.round(actualDrop),
            elevation: Math.round(upperY),
            flowDirX: dirX,
            flowDirZ: dirZ
          });
        }
      }

      // Mark Merrick Highland Falls exact cliff break directly from Eastern River's actual lip & plunge points!
      if (spec.id === 'eastern_river') {
        let lipIdx = -1;
        for (let i = 0; i < points.length - 1; i++) {
          if (points[i].z <= -176.5 && points[i + 1].z >= -173.5) {
            lipIdx = i;
            break;
          }
        }
        if (lipIdx >= 0) {
          const pLip = points[lipIdx];
          const pPlunge = points[lipIdx + 1];
          pLip.waterfallBreak = true;
          const dX = pPlunge.x - pLip.x;
          const dZ = pPlunge.z - pLip.z;
          const dL = Math.hypot(dX, dZ) || 1.0;
          waterfalls.push({
            id: 'eastern_river_highland_falls',
            riverName: 'Eastern River',
            name: 'Merrick Highland Falls',
            x: pLip.x,
            z: pLip.z,
            lipX: pLip.x,
            lipZ: pLip.z,
            upperY: pLip.waterY,
            plungeX: pPlunge.x,
            plungeZ: pPlunge.z,
            lowerY: pPlunge.waterY,
            forwardThrow: dL,
            halfWidth: pLip.halfWidth * 1.06,
            dropMeters: Math.round(pLip.waterY - pPlunge.waterY),
            elevation: Math.round(pLip.waterY),
            flowDirX: dX / dL,
            flowDirZ: dZ / dL
          });
        }
      }

      // Recompute exact alongMeters and smooth slope + Venturi narrowing speed (no sudden jumps!)
      points[0].alongMeters = 0;
      for (let i = 1; i < points.length; i++) {
        points[i].alongMeters =
          points[i - 1].alongMeters + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      }

      const avgHalfW = (spec.minHalfW + spec.maxHalfW) * 0.5;
      const rawSpeeds = new Float32Array(points.length);
      for (let i = 0; i < points.length; i++) {
        const pPrev = points[Math.max(0, i - 1)];
        const pNext = points[Math.min(points.length - 1, i + 1)];
        const dist = Math.max(1, Math.hypot(pNext.x - pPrev.x, pNext.z - pPrev.z));
        const isFallAdj = points[i].waterfallBreak || (i > 0 && points[i - 1].waterfallBreak);
        const slope = isFallAdj ? 0.022 : Math.max(0, (pPrev.waterY - pNext.waterY) / dist);
        // Venturi continuity: narrower stretches accelerate smoothly, wider stretches slow down smoothly
        const venturi = clamp(Math.pow(avgHalfW / Math.max(5.0, points[i].halfWidth), 0.55), 0.72, 1.45);
        rawSpeeds[i] = clamp((0.72 + slope * 125.0) * venturi, 0.65, 3.4);
      }

      // 5-pass Gaussian smoothing along the river so speed & turbulence ALWAYS transition butter-smoothly
      const smoothBuf = new Float32Array(points.length);
      for (let pass = 0; pass < 5; pass++) {
        for (let i = 0; i < points.length; i++) {
          const a = rawSpeeds[Math.max(0, i - 1)];
          const b = rawSpeeds[i];
          const c = rawSpeeds[Math.min(points.length - 1, i + 1)];
          smoothBuf[i] = a * 0.25 + b * 0.5 + c * 0.25;
        }
        rawSpeeds.set(smoothBuf);
      }
      for (let i = 0; i < points.length; i++) {
        points[i].speed = rawSpeeds[i];
      }

      for (const wf of detectedFalls) {
        waterfalls.push(wf);
      }

      const builtRiver = {
        id: spec.id,
        name: spec.name,
        isTributary: !!spec.isTributary,
        parentRiverId: spec.parentRiverId || null,
        widthMeters: spec.widthMeters,
        depthMeters: spec.depthMeters,
        baseSpeed: spec.baseSpeed,
        murkiness: spec.murkiness,
        waterColor: spec.waterColor,
        shallowColor: spec.shallowColor,
        maxHalfWidth: spec.maxHalfW,
        points
      };
      rivers.push(builtRiver);
      riverById.set(spec.id, builtRiver);
    }

    return { rivers, waterfalls };
  }

  function getWaterfallName(idx, riverName) {
    const names = [
      'Thunderstep Falls',
      'Redrock Cataract',
      'Silverveil Cascade',
      'Devil’s Plunge',
      'Widow’s Drop',
      'Ochre Shelf Falls',
      'Ironstone Cascade',
      'Highpass Falls'
    ];
    return names[idx % names.length] || `${riverName} Falls`;
  }

  const { rivers, waterfalls } = buildRivers();

  // --- Native American Tribal Territories & Settlements ---
  const tribalTerritories = [
    {
      id: 'tawani_nation',
      name: 'Tawani Nation',
      subtitle: 'Timberlands & Lake Clans',
      color: 'rgba(94, 212, 186, 0.72)',
      fill: 'rgba(64, 178, 154, 0.10)',
      labelPos: [-13600, -8600],
      polygon: [
        [-19200, -10800],
        [-9400, -11000],
        [-7200, -7600],
        [-9800, -5200],
        [-16800, -5600],
        [-20400, -8200]
      ]
    },
    {
      id: 'ashkawi_nation',
      name: 'Ashkawi Plains Clans',
      subtitle: 'Horse & River Nomads',
      color: 'rgba(244, 186, 98, 0.75)',
      fill: 'rgba(232, 168, 72, 0.09)',
      labelPos: [-18600, 600],
      polygon: [
        [-22800, -3400],
        [-14200, -3600],
        [-12600, 2600],
        [-17400, 4200],
        [-21800, 2200]
      ]
    },
    {
      id: 'sunkai_clans',
      name: 'Sunkai Mesa People',
      subtitle: 'Canyon & Cliff Dwellers',
      color: 'rgba(235, 118, 86, 0.78)',
      fill: 'rgba(220, 102, 72, 0.10)',
      labelPos: [-26400, 8200],
      polygon: [
        [-30600, 2400],
        [-23400, 2800],
        [-21200, 8600],
        [-26400, 10800],
        [-31200, 7800]
      ]
    }
  ];

  const nativeSettlements = [
    {
      id: 'cedarwater_village',
      name: 'Cedarwater Village',
      tribe: 'Tawani Nation',
      tier: 'native_settlement',
      tierLabel: 'Tawani Lakeside Village',
      x: -13360,
      z: -7000
    },
    {
      id: 'birchshore_camp',
      name: 'Birchshore Lodges',
      tribe: 'Tawani Nation',
      tier: 'native_settlement',
      tierLabel: 'Tawani Forest Camp',
      x: -16800,
      z: -9200
    },
    {
      id: 'buffalo_bend',
      name: 'Buffalo Bend Camp',
      tribe: 'Ashkawi Plains Clans',
      tier: 'native_settlement',
      tierLabel: 'Ashkawi Great Encampment',
      x: -18800,
      z: -1150
    },
    {
      id: 'wind_river_camp',
      name: 'Red Grass Circle',
      tribe: 'Ashkawi Plains Clans',
      tier: 'native_settlement',
      tierLabel: 'Ashkawi Hunting Camp',
      x: -14800,
      z: 1950
    },
    {
      id: 'cliffshade_pueblo',
      name: 'Cliffshade Pueblo',
      tribe: 'Sunkai Mesa People',
      tier: 'native_settlement',
      tierLabel: 'Sunkai Canyon Cliff Dwelling',
      x: -25200,
      z: 3760
    },
    {
      id: 'sunstone_rim_village',
      name: 'Ochre Rim Village',
      tribe: 'Sunkai Mesa People',
      tier: 'native_settlement',
      tierLabel: 'Sunkai Mesa Settlement',
      x: -26800,
      z: 7900
    }
  ];

  // --- Exploration Landmarks & Natural Wonders ---
  const landmarks = [
    {
      id: 'medicine_wheel',
      name: 'The Great Medicine Wheel',
      kind: 'Sacred Stone Circle',
      icon: 'wheel',
      x: -22400,
      z: -6200,
      description: 'Ancient hilltop stone alignment revered by the Plains & Timberlands tribes.'
    },
    {
      id: 'emerald_veil',
      name: 'Emerald Veil Valley',
      kind: 'Hidden Waterfall Sanctuary',
      icon: 'valley',
      x: hiddenValley.cx,
      z: hiddenValley.cz,
      description: 'Secluded cliff-ringed valley fed by a 42m cascade and misty emerald pool.'
    },
    {
      id: 'scarlet_gorge_overlook',
      name: 'Scarlet Gorge',
      kind: 'Great Red-Rock Canyon',
      icon: 'canyon',
      x: -24200,
      z: 4550,
      description: 'Massive 118m-deep terraced sandstone chasm slicing through the Badlands.'
    },
    {
      id: 'twin_arch_butte',
      name: 'Twin Arch Butte',
      kind: 'Natural Sandstone Arch',
      icon: 'arch',
      x: -29400,
      z: 5900,
      description: 'Towering weathered red-rock bridge visible for miles across the desert.'
    },
    {
      id: 'whispering_grove',
      name: 'Whispering Pines Hollow',
      kind: 'Ancient Old-Growth Grove',
      icon: 'grove',
      x: -8800,
      z: -8600,
      description: 'Untouched cathedral of giant pines surrounding a quiet moss-lined spring.'
    },
    {
      id: 'ghost_shaft',
      name: 'Lost 49er Mine & Hot Springs',
      kind: 'Abandoned Gold Shaft',
      icon: 'ruin',
      x: -33600,
      z: -2400,
      description: 'Collapsed timber adits and steaming mineral pools high in the western ridges.'
    },
    {
      id: 'smugglers_cove',
      name: 'Smuggler’s Sea Caves',
      kind: 'Hidden Coastal Grotto',
      icon: 'cove',
      x: getCoastlineX(7100) - 180,
      z: 7100,
      description: 'Tidal sea arches and hidden contraband caches beneath the southern cliffs.'
    },
    // --- Southern Frontier & Longhorn Range Wonders ---
    {
      id: 'devils_well',
      name: 'Devil’s Well Sinkhole',
      kind: 'Limestone Cenote & Watering Hole',
      icon: 'valley',
      x: -14400,
      z: 8900,
      description: 'Deep turquoise sinkhole spring on the open range where wild buffalo and longhorns gather.'
    },
    {
      id: 'petrified_forest',
      name: 'Stonewood Badlands',
      kind: 'Petrified Forest & Spires',
      icon: 'arch',
      x: -20600,
      z: 10100,
      description: 'Sunbleached badlands strewn with ancient jewel-toned petrified logs and clay hoodoos.'
    },
    {
      id: 'san_mateo_mission',
      name: 'Old San Mateo Mission',
      kind: 'Ruined Frontier Mission',
      icon: 'ruin',
      x: -7400,
      z: 9600,
      description: 'Crumbling 18th-century adobe bell tower and quiet courtyard overlooking the southern range.'
    }
  ];

  // --- Data-Driven Colonial & Frontier Settlement Registry ---
  const saltmarshX = Math.round(getCoastlineX(3600) - 320);
  const capeHalcyonX = Math.round(getCoastlineX(-7400) - 100);
  const kingsfordX = Math.round(getCoastlineX(-2900) - 360);
  const settlements = [
    // --- EASTERN SEABOARD & BORDERLANDS (Dense & Closer Together) ---
    {
      id: 'port_merrick',
      name: 'Port Merrick',
      tier: 'port_city',
      tierLabel: 'Industrial Port City',
      x: 215,
      z: 0,
      biome: 'Eastern Seaboard',
      playable: true
    },
    {
      id: 'saltmarsh_landing',
      name: 'Saltmarsh Landing',
      tier: 'frontier_settlement',
      tierLabel: 'Coastal Fishing Village',
      x: saltmarshX,
      z: 3600,
      biome: 'Eastern Seaboard'
    },
    {
      id: 'cape_halcyon',
      name: 'Cape Halcyon',
      tier: 'port_city',
      tierLabel: 'Northern Trade Port',
      x: capeHalcyonX,
      z: -7400,
      biome: 'Eastern Seaboard'
    },
    {
      id: 'kingsford',
      name: 'Kingsford',
      tier: 'frontier_settlement',
      tierLabel: 'Estuary Ferry Town',
      x: kingsfordX,
      z: -2900,
      biome: 'Eastern Seaboard'
    },
    {
      id: 'hollowbrook',
      name: 'Hollowbrook',
      tier: 'railhead_town',
      tierLabel: 'County Seat & Railhead',
      x: -1650,
      z: 180,
      biome: 'Eastern Seaboard',
      playable: true
    },
    {
      id: 'millfield',
      name: 'Millfield',
      tier: 'frontier_settlement',
      tierLabel: 'Gristmill & Farmstead',
      x: -2800,
      z: 2700,
      biome: 'Rolling Borderlands'
    },
    {
      id: 'ashford_creek',
      name: 'Ashford Creek',
      tier: 'frontier_settlement',
      tierLabel: 'Frontier Settlement',
      x: -4400,
      z: -620,
      biome: 'Rolling Borderlands',
      playable: true
    },
    {
      id: 'briggs_ferry',
      name: 'Briggs Ferry',
      tier: 'frontier_settlement',
      tierLabel: 'River Crossing Town',
      x: -5100,
      z: -4800,
      biome: 'Northern Timberlands'
    },
    {
      id: 'clearwater_station',
      name: 'Clearwater Station',
      tier: 'railhead_town',
      tierLabel: 'Lakeside Railhead',
      x: -5800,
      z: 3100,
      biome: 'Rolling Borderlands'
    },
    {
      id: 'pine_hollow',
      name: 'Pine Hollow',
      tier: 'frontier_settlement',
      tierLabel: 'Borderland Outpost',
      x: -7600,
      z: 5400,
      biome: 'Rolling Borderlands'
    },
    {
      id: 'creekbend',
      name: 'Creekbend Station',
      tier: 'railhead_town',
      tierLabel: 'Railhead & Timber Town',
      x: -8200,
      z: -1160,
      biome: 'Rolling Borderlands'
    },
    {
      id: 'timberline_mill',
      name: 'Timberline Mill',
      tier: 'camp',
      tierLabel: 'Logging Camp & Pier',
      x: -10300,
      z: -7100,
      biome: 'Northern Timberlands'
    },

    // --- WESTERN FRONTIER (Sparse, Vast & Far Apart) ---
    {
      id: 'redwater_junction',
      name: 'Redwater Junction',
      tier: 'railhead_town',
      tierLabel: 'Plains Railhead Terminus',
      x: -16100,
      z: -1680,
      biome: 'Great Plains'
    },
    {
      id: 'prairie_crossing',
      name: 'Prairie Crossing',
      tier: 'frontier_settlement',
      tierLabel: 'Cattle & Caravan Hub',
      x: -15600,
      z: 4200,
      biome: 'Great Plains'
    },
    {
      id: 'broken_spur_ranch',
      name: 'Broken Spur Ranch',
      tier: 'camp',
      tierLabel: 'Southern Longhorn Cattle Station',
      x: -11600,
      z: 8400,
      biome: 'Great Plains'
    },
    {
      id: 'windbreak_camp',
      name: 'Windbreak Post',
      tier: 'camp',
      tierLabel: 'Trading Post',
      x: -19400,
      z: -6900,
      biome: 'Great Plains'
    },
    {
      id: 'dusty_gulch',
      name: 'Dusty Gulch',
      tier: 'frontier_settlement',
      tierLabel: 'Badlands Frontier Town',
      x: -24200,
      z: 5900,
      biome: 'Red-Rock Mesas & Badlands'
    },
    {
      id: 'mesa_watch',
      name: 'Sunstone Mesa',
      tier: 'camp',
      tierLabel: 'Outlaw & Prospector Refuge',
      x: -27800,
      z: 1900,
      biome: 'Red-Rock Mesas & Badlands'
    },
    {
      id: 'silverpeak',
      name: 'Silverpeak Diggings',
      tier: 'frontier_settlement',
      tierLabel: 'Gold & Silver Mining Camp',
      x: -31200,
      z: -5100,
      biome: 'Mountain Mining Ridges'
    },
    {
      id: 'highpass_fort',
      name: 'Fort Highpass',
      tier: 'camp',
      tierLabel: 'Alpine Pass Outpost',
      x: -33400,
      z: 2400,
      biome: 'Mountain Mining Ridges'
    }
  ];

  for (const s of settlements) {
    s.elevation = Math.round(getBaseElevation(s.x, s.z));
  }
  for (const ns of nativeSettlements) {
    ns.elevation = Math.round(getBaseElevation(ns.x, ns.z));
  }
  for (const lm of landmarks) {
    lm.elevation = Math.round(getBaseElevation(lm.x, lm.z));
  }

  // Build an inland-following coastal road helper so roads hug the land and never cross Atlantic bays
  function buildInlandSegment(pStart, pEnd, steps = 10, minInlandMargin = 320) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = lerp(pStart[1], pEnd[1], t);
      const rawX = lerp(pStart[0], pEnd[0], t);
      const maxLandX = getCoastlineX(z) - minInlandMargin;
      out.push([Math.min(rawX, maxLandX), z]);
    }
    return out;
  }

  // Connect Port Merrick's Westgate Cross Street cleanly north & south, and align straight through
  // Saltmarsh Landing (E-W Main St), Kingsford (E-W Cobblestone Main St), and Cape Halcyon's Westgate Cross St!
  const coastalPostRoad = [
    [saltmarshX + 26, 3600],
    [saltmarshX - 44, 3600],
    ...buildInlandSegment([saltmarshX - 44, 3600], [157, 72], 6, 220).slice(1),
    [157, 42],
    [157, -42],
    [157, -72],
    ...buildInlandSegment([157, -72], [kingsfordX + 54, -2900], 6, 260).slice(1),
    [kingsfordX + 46, -2900],
    [kingsfordX - 46, -2900],
    ...buildInlandSegment([kingsfordX - 46, -2900], [capeHalcyonX - 58, -7400 + 72], 10, 320).slice(1),
    [capeHalcyonX - 58, -7400 + 42],
    [capeHalcyonX - 58, -7400 - 42]
  ];

  // Main Trunk Railroad & Southern Branch — aligned dead-straight East-West through every Railhead Depot corridor (z = originZ - 56)
  // and cleanly bypassing non-rail settlements like Millfield!
  const railroads = [
    [
      [294, -56],
      [-150, -56],
      [-760, 28],
      [-1584, 124], // Hollowbrook Railhead East approach (originZ 180 - 56)
      [-1716, 124], // Hollowbrook Railhead West exit
      [-4400, -685], // Safely north of Ashford Creek
      [-8134, -1216], // Creekbend Station East approach (originZ -1160 - 56)
      [-8266, -1216], // Creekbend Station West exit
      [-12400, -1620],
      [-16034, -1736], // Redwater Junction East approach (originZ -1680 - 56)
      [-16166, -1736]  // Redwater Junction West terminus
    ],
    [
      [-1650, 124],
      [-1716, 124],
      [-1820, 240],
      [-2800, 2630],  // Passes 70m north of Millfield farmstead (never clips buildings!)
      [-5734, 3044],  // Clearwater Station East approach (originZ 3100 - 56)
      [-5866, 3044]   // Clearwater Station West terminus
    ]
  ];

  // Regional Highways & Frontier Trails — every long path enters & exits strictly aligned with each town's Main St (or Cross St / Fort Gate)!
  const trails = [
    // 1. Main East-West Highway: Port Merrick West Gate -> Hollowbrook Cobblestone Main St -> Ashford Creek Main St
    [
      [128, 0],
      [62, 0],
      [-150, 0],
      [-640, 68],
      [-1180, 145],
      [-1588, 180], // Hollowbrook East Main St entrance
      [-1712, 180], // Hollowbrook West Main St exit
      [-3100, -240],
      [-4354, -620], // Ashford Creek East Main St entrance
      [-4446, -620]  // Ashford Creek West Main St exit
    ],
    // 2. Coastal Post Road (Saltmarsh -> Port Merrick -> Kingsford Cobblestone Main St -> Cape Halcyon)
    coastalPostRoad,
    // 3. Northern Timberlands Trail: Kingsford West Gate -> Briggs Ferry Main St (under Gate Arch!) -> Timberline Mill
    [
      [kingsfordX - 46, -2900],
      [-5054, -4800], // Briggs Ferry East Main St entrance (aligned straight under Timber Gate Arch!)
      [-5146, -4800], // Briggs Ferry West Main St exit
      [-10274, -7100], // Timberline Mill open East camp entrance
      [-10292, -7100]
    ],
    // 4. Hollowbrook -> Millfield Main St -> Clearwater Station Cobblestone Main St
    [
      [-1650, 180],
      [-1650, 232], // South down Hollowbrook's open Cross St
      [-2754, 2700], // Millfield East Main St entrance
      [-2846, 2700], // Millfield West Main St exit
      [-5738, 3100], // Clearwater Station East Main St entrance
      [-5862, 3100]  // Clearwater Station West Main St exit
    ],
    // 5. Northern Frontier & Mountain Trail: Redwater Junction Main St -> Windbreak Post -> Silverpeak Main St
    [
      [-16038, -1680], // Redwater Junction East Main St
      [-16162, -1680], // Redwater Junction West Main St exit
      [-16260, -1760],
      [-19372, -6898], // Windbreak Post East camp lane (clear of northern cabin/tents & southern wagons)
      [-19428, -6898], // Windbreak Post West camp exit
      [-25200, -6200],
      [-31154, -5100], // Silverpeak Diggings East Main St entrance
      [-31242, -5100]  // Silverpeak Diggings West Main St exit
    ],
    // 6. Southern Frontier & Badlands Trail: Clearwater -> Pine Hollow -> Prairie Crossing -> Dusty Gulch -> Sunstone Mesa -> Fort Highpass Gate
    [
      [-5862, 3100],  // Clearwater Station West Main St exit
      [-5960, 3220],
      [-7554, 5400],  // Pine Hollow East Main St entrance
      [-7646, 5400],  // Pine Hollow West Main St exit
      [-15550, 4200], // Prairie Crossing East Main St entrance
      [-15650, 4200], // Prairie Crossing West Main St exit
      [-24152, 5900], // Dusty Gulch East Main St entrance
      [-24248, 5900], // Dusty Gulch West Main St exit
      [-27772, 1901], // Sunstone Mesa open central camp lane
      [-27828, 1901],
      [-33400, 2442], // Fort Highpass South approach (aligned straight through South Palisade Gate Arch!)
      [-33400, 2406]
    ],
    // 7. Plains Cattle Trail: Redwater Junction South Cross St -> Prairie Crossing -> Broken Spur Ranch -> Pine Hollow
    [
      [-16100, -1680],
      [-16100, -1622], // South down Redwater Junction's open Cross St
      [-15490, 4120],
      [-15550, 4200],  // Connects cleanly into Prairie Crossing East Main St entrance
      [-15480, 4340],
      [-11628, 8401],  // Broken Spur Ranch West camp entrance (between bunkhouse/barn & south wagon)
      [-11602, 8401],
      [-11598, 8422],  // Curves south cleanly around the East cattle corral
      [-11560, 8418],
      [-7554, 5400]    // Connects cleanly into Pine Hollow East Main St entrance
    ],
    // 8. Creekbend Station Feeder: Ashford Creek West Main St -> Creekbend Station Main St -> Redwater Junction East Main St
    [
      [-4446, -620],
      [-8138, -1160],  // Creekbend Station East Main St entrance
      [-8262, -1160],  // Creekbend Station West Main St exit
      [-16038, -1680]  // Connects cleanly into Redwater Junction East Main St entrance
    ]
  ];

  function samplePoint(x, z) {
    const w = getBiomeWeights(x, z);
    const elevation = getBaseElevation(x, z, w);

    let dominant = BIOMES.easternSeaboard;
    if (elevation <= 0.2 && w.inlandDist < 120) {
      dominant = BIOMES.ocean;
    } else {
      const candidates = [
        [w.seaboard, BIOMES.easternSeaboard],
        [w.borderlands, BIOMES.rollingBorderlands],
        [w.forest, BIOMES.denseForest],
        [w.plains, BIOMES.greatPlains],
        [w.mesas, BIOMES.redRockMesas],
        [w.mountains, BIOMES.mountainRidges]
      ];
      candidates.sort((a, b) => b[0] - a[0]);
      dominant = candidates[0][1];
    }

    const subBiome = getSubBiome(x, z, w, elevation);
    return { elevation, weights: w, biome: dominant, subBiome };
  }

  // --- Precomputed Spatial Bounds & Plateau Registry for Real-Time 3D Streaming ---
  // 1. Settlement plateau footprints (flatten ground smoothly under every settlement & Native village)
  const plateauEntries = [];
  for (const s of settlements) {
    const isPort = s.tier === 'port_city';
    const isRail = s.tier === 'railhead_town';
    const isTown = s.tier === 'frontier_settlement';
    const radiusX = isPort ? 102 : isRail ? 62 : isTown ? 42 : 28;
    const radiusZ = isPort ? 82 : isRail ? 60 : isTown ? 34 : 26;
    const fade = isPort ? 52 : isRail ? 44 : 34;
    // Port cities sit at seawall level y = 0; inland settlements sit naturally on their local plateau elevation
    const plateauY = isPort ? 0 : Math.max(2.5, Math.round(getBaseElevation(s.x, s.z) * 2) / 2);
    s.radiusX = radiusX;
    s.radiusZ = radiusZ;
    s.fade = fade;
    s.plateauY = plateauY;
    s.elevation = Math.round(plateauY);
    plateauEntries.push({
      x: s.x,
      z: s.z,
      radiusX,
      radiusZ,
      fade,
      plateauY,
      minX: s.x - radiusX - fade,
      maxX: s.x + radiusX + fade,
      minZ: s.z - radiusZ - fade,
      maxZ: s.z + radiusZ + fade
    });
  }
  for (const ns of nativeSettlements) {
    const radiusX = 34;
    const radiusZ = 34;
    const fade = 28;
    const plateauY = Math.max(3.0, Math.round(getBaseElevation(ns.x, ns.z) * 2) / 2);
    ns.radiusX = radiusX;
    ns.radiusZ = radiusZ;
    ns.fade = fade;
    ns.plateauY = plateauY;
    ns.elevation = Math.round(plateauY);
    plateauEntries.push({
      x: ns.x,
      z: ns.z,
      radiusX,
      radiusZ,
      fade,
      plateauY,
      minX: ns.x - radiusX - fade,
      maxX: ns.x + radiusX + fade,
      minZ: ns.z - radiusZ - fade,
      maxZ: ns.z + radiusZ + fade
    });
  }

  // 2. Lake bounding boxes for O(1) rejection
  for (const lake of lakes) {
    const pad = Math.max(lake.rx, lake.rz) * 1.65;
    lake.minX = lake.cx - pad;
    lake.maxX = lake.cx + pad;
    lake.minZ = lake.cz - pad;
    lake.maxZ = lake.cz + pad;
  }

  // 3. River bounding boxes with per-river variable width & valley reach
  for (const river of rivers) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const maxHW = river.maxHalfWidth || 20;
    const valleyReach = maxHW * 3.0 + 32;
    river.walkHalfWidth = maxHW;
    river.valleyReach = valleyReach;
    for (const p of river.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    river.minX = minX - valleyReach;
    river.maxX = maxX + valleyReach;
    river.minZ = minZ - valleyReach;
    river.maxZ = maxZ + valleyReach;
  }

  // 4. Road & Railroad bounding boxes for fast trail painting & gentle grading
  const routeSegments = [];
  const addRoutes = (list, isRail) => {
    for (const poly of list) {
      for (let i = 0; i < poly.length - 1; i++) {
        const ax = poly[i][0], az = poly[i][1];
        const bx = poly[i + 1][0], bz = poly[i + 1][1];
        const pad = isRail ? 24 : 20;
        routeSegments.push({
          ax, az, bx, bz,
          vx: bx - ax,
          vz: bz - az,
          lenSq: (bx - ax) * (bx - ax) + (bz - az) * (bz - az) + 1e-6,
          isRail,
          minX: Math.min(ax, bx) - pad,
          maxX: Math.max(ax, bx) + pad,
          minZ: Math.min(az, bz) - pad,
          maxZ: Math.max(az, bz) + pad
        });
      }
    }
  };
  addRoutes(railroads, true);
  addRoutes(trails, false);

  // 5. Automatic Path-Over-River Bridge Detection across the entire 40 km x 25 km frontier!
  function segmentIntersect2D(ax, az, bx, bz, cx, cz, dx, dz) {
    const rX = bx - ax, rZ = bz - az;
    const sX = dx - cx, sZ = dz - cz;
    const denom = rX * sZ - rZ * sX;
    if (Math.abs(denom) < 1e-6) return null;
    const qpX = cx - ax, qpZ = cz - az;
    const t = (qpX * sZ - qpZ * sX) / denom;
    const u = (qpX * rZ - qpZ * rX) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return { x: ax + t * rX, z: az + t * rZ, t, u };
    }
    return null;
  }

  const bridges = [];
  for (let sIdx = 0; sIdx < routeSegments.length; sIdx++) {
    const seg = routeSegments[sIdx];
    const segLen = Math.hypot(seg.vx, seg.vz) || 1.0;
    const dirX = seg.vx / segLen;
    const dirZ = seg.vz / segLen;

    for (let rIdx = 0; rIdx < rivers.length; rIdx++) {
      const river = rivers[rIdx];
      if (seg.maxX < river.minX || seg.minX > river.maxX || seg.maxZ < river.minZ || seg.minZ > river.maxZ) {
        continue;
      }
      const pts = river.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (a.inLake || b.inLake) continue;
        const hit = segmentIntersect2D(seg.ax, seg.az, seg.bx, seg.bz, a.x, a.z, b.x, b.z);
        if (!hit) continue;

        // Skip Port Merrick's already-placed Stone Arch Bridge (62, 0) and Rail Trestle (62, -56)
        if (Math.hypot(hit.x - 62, hit.z) < 35 || Math.hypot(hit.x - 62, hit.z + 56) < 35) continue;

        // Deduplicate crossings within 65m of an existing bridge of the same type
        let dup = false;
        for (let k = 0; k < bridges.length; k++) {
          if (bridges[k].isRail === seg.isRail && Math.hypot(bridges[k].x - hit.x, bridges[k].z - hit.z) < 65) {
            dup = true;
            break;
          }
        }
        if (dup) continue;

        const waterY = lerp(a.waterY, b.waterY, hit.u);
        const halfW = lerp(a.halfWidth, b.halfWidth, hit.u);
        const depth = lerp(a.depth, b.depth, hit.u);
        const bw = getBiomeWeights(hit.x, hit.z);
        const style = seg.isRail
          ? 'rail_trestle'
          : bw.seaboard + bw.borderlands > 0.5
            ? 'stone_arch'
            : 'timber_truss';

        // Account for oblique crossing angle & surrounding bank rim elevation so entrenched river gaps get
        // high-level bridges spanning rim-to-rim instead of forcing super-steep drops down to the water!
        const rLen = Math.hypot(b.x - a.x, b.z - a.z) || 1.0;
        const rDirX = (b.x - a.x) / rLen;
        const rDirZ = (b.z - a.z) / rLen;
        const sinCross = Math.max(0.55, Math.abs(dirX * rDirZ - dirZ * rDirX));
        const baseSpan = clamp((halfW * 2.0) / sinCross + 16.0, 24.0, 96.0);
        const rimSampleDist = baseSpan * 0.5 + 30.0;
        const rimA = getBaseElevation(hit.x - dirX * rimSampleDist, hit.z - dirZ * rimSampleDist);
        const rimB = getBaseElevation(hit.x + dirX * rimSampleDist, hit.z + dirZ * rimSampleDist);
        const minRim = Math.min(rimA, rimB);
        const avgRim = (rimA + rimB) * 0.5;
        const minDeckY = waterY + (seg.isRail ? 2.6 : 2.3);
        const deckY = clamp(lerp(minRim, avgRim, 0.45) - 0.35, minDeckY, waterY + 18.0);
        const elevationLift = Math.max(0, deckY - minDeckY);
        const span = clamp(baseSpan + elevationLift * 2.0, baseSpan, 128.0);
        const halfSpan = span * 0.5;
        const approachLen = 78.0;
        const reach = halfSpan + approachLen + 22.0;

        bridges.push({
          id: `bridge_${bridges.length + 1}_${river.id}`,
          riverId: river.id,
          riverName: river.name,
          isRail: seg.isRail,
          style,
          x: hit.x,
          z: hit.z,
          waterY,
          deckY,
          bedY: waterY - depth - 1.2,
          span,
          halfSpan,
          approachLen,
          width: seg.isRail ? 3.4 : 6.6,
          dirX,
          dirZ,
          rotY: Math.atan2(-dirZ, dirX), // Local +X axis aligns with (dirX, dirZ)
          minX: hit.x - reach,
          maxX: hit.x + reach,
          minZ: hit.z - reach,
          maxZ: hit.z + reach
        });
      }
    }
  }

  function queryLake(x, z) {
    for (let i = 0; i < lakes.length; i++) {
      const lake = lakes[i];
      if (x < lake.minX || x > lake.maxX || z < lake.minZ || z > lake.maxZ) continue;
      const lf = getLakeFactor(x, z, lake);
      if (lf.normDist < 1.55) {
        return { lake, inside: lf.inside, normDist: lf.normDist, waterY: lake.waterY, depth: lake.depth };
      }
    }
    return null;
  }

  // Query ALL rivers whose valley reach covers (x, z) — enables clean confluences & diverse per-point depth/width!
  function queryRiversAt(x, z, out = []) {
    out.length = 0;
    for (let r = 0; r < rivers.length; r++) {
      const river = rivers[r];
      if (x < river.minX || x > river.maxX || z < river.minZ || z > river.maxZ) continue;
      const pts = river.points;
      const maxReach = river.valleyReach;
      let minD = maxReach;
      let bestWaterY = 0;
      let bestHalfW = 10;
      let bestDepth = 3.0;
      let bestSpeed = 1.0;
      let bestFlowX = 1.0;
      let bestFlowZ = 0.0;
      let bestInLake = false;
      let bestConfFade = 1.0;
      let found = false;

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const sMinX = a.x < b.x ? a.x : b.x;
        if (x < sMinX - maxReach) continue;
        const sMaxX = a.x > b.x ? a.x : b.x;
        if (x > sMaxX + maxReach) continue;
        const sMinZ = a.z < b.z ? a.z : b.z;
        if (z < sMinZ - maxReach) continue;
        const sMaxZ = a.z > b.z ? a.z : b.z;
        if (z > sMaxZ + maxReach) continue;

        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz + 1e-6;
        const t = clamp(((x - a.x) * vx + (z - a.z) * vz) / lenSq, 0, 1);
        const dx = x - (a.x + vx * t);
        const dz = z - (a.z + vz * t);
        const d = Math.hypot(dx, dz);
        if (d < minD) {
          minD = d;
          bestWaterY = lerp(a.waterY, b.waterY, t);
          bestHalfW = lerp(a.halfWidth, b.halfWidth, t);
          bestDepth = lerp(a.depth, b.depth, t);
          bestSpeed = lerp(a.speed, b.speed, t);
          const invLen = 1.0 / Math.sqrt(lenSq);
          bestFlowX = vx * invLen;
          bestFlowZ = vz * invLen;
          bestInLake = !!(a.inLake && b.inLake);
          bestConfFade = lerp(a.confluenceFade, b.confluenceFade, t);
          found = true;
        }
      }
      if (found) {
        const localReach = bestHalfW * 2.8 + 26;
        if (minD < localReach) {
          out.push({
            river,
            dist: minD,
            waterY: bestWaterY,
            halfWidth: bestHalfW,
            valleyReach: localReach,
            channelDepth: bestDepth,
            speed: bestSpeed,
            flowDirX: bestFlowX,
            flowDirZ: bestFlowZ,
            inLake: bestInLake,
            confluenceFade: bestConfFade
          });
        }
      }
    }
    return out;
  }

  // Convenience single-nearest river wrapper
  const _singleRiverBuf = [];
  function queryRiver(x, z) {
    const list = queryRiversAt(x, z, _singleRiverBuf);
    if (list.length === 0) return null;
    let best = list[0];
    for (let i = 1; i < list.length; i++) {
      if (list[i].dist < best.dist) best = list[i];
    }
    return best;
  }

  function queryRoute(x, z) {
    let minRoad = Infinity;
    let minRail = Infinity;
    let roadDirX = 1;
    let roadDirZ = 0;
    let railDirX = 1;
    let railDirZ = 0;
    for (let i = 0; i < routeSegments.length; i++) {
      const seg = routeSegments[i];
      if (x < seg.minX || x > seg.maxX || z < seg.minZ || z > seg.maxZ) continue;
      const t = clamp(((x - seg.ax) * seg.vx + (z - seg.az) * seg.vz) / seg.lenSq, 0, 1);
      const dx = x - (seg.ax + seg.vx * t);
      const dz = z - (seg.az + seg.vz * t);
      const d = Math.hypot(dx, dz);
      if (seg.isRail) {
        if (d < minRail) {
          minRail = d;
          const invL = 1.0 / Math.sqrt(seg.lenSq);
          railDirX = seg.vx * invL;
          railDirZ = seg.vz * invL;
        }
      } else {
        if (d < minRoad) {
          minRoad = d;
          const invL = 1.0 / Math.sqrt(seg.lenSq);
          roadDirX = seg.vx * invL;
          roadDirZ = seg.vz * invL;
        }
      }
    }
    return { roadDist: minRoad, railDist: minRail, roadDirX, roadDirZ, railDirX, railDirZ };
  }

  // Query graded bridge-approach embankments so trails meet every bridge deck gently with ZERO cliff drops!
  function queryBridgeApproach(x, z) {
    let bestBlend = 0;
    let bestTargetY = 0;
    let bestBridge = null;
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (x < br.minX || x > br.maxX || z < br.minZ || z > br.maxZ) continue;
      const dx = x - br.x;
      const dz = z - br.z;
      const along = Math.abs(dx * br.dirX + dz * br.dirZ);
      const across = Math.abs(-dx * br.dirZ + dz * br.dirX);
      const halfW = br.width * 0.5;
      if (across > halfW + 22.0 || along > br.halfSpan + br.approachLen) continue;
      // Keep the actual river channel under the bridge span carved cleanly; grade banks starting at abutments!
      if (along < br.halfSpan - 2.0) continue;

      const latMask = 1.0 - smoothstep(halfW + 3.5, halfW + 20.0, across);
      const entryFade = smoothstep(br.halfSpan - 2.0, br.halfSpan + 2.5, along);
      const exitFade = 1.0 - smoothstep(br.halfSpan + 10.0, br.halfSpan + br.approachLen, along);
      const blend = latMask * entryFade * exitFade;
      if (blend > bestBlend) {
        bestBlend = blend;
        bestTargetY = br.deckY - 0.14;
        bestBridge = br;
      }
    }
    return bestBlend > 0.001 ? { blend: bestBlend, targetY: bestTargetY, bridge: bestBridge } : null;
  }

  function querySettlementPlateau(x, z) {
    let bestBlend = 0;
    let bestY = 0;
    let inside = false;
    for (let i = 0; i < plateauEntries.length; i++) {
      const p = plateauEntries[i];
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      const dx = Math.max(0, Math.abs(x - p.x) - p.radiusX);
      const dz = Math.max(0, Math.abs(z - p.z) - p.radiusZ);
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.001) {
        return { blend: 1.0, plateauY: p.plateauY, inside: true, entry: p };
      }
      const b = 1.0 - smoothstep(0, p.fade, dist);
      if (b > bestBlend) {
        bestBlend = b;
        bestY = p.plateauY;
      }
    }
    return bestBlend > 0 ? { blend: bestBlend, plateauY: bestY, inside } : null;
  }

  return {
    seed,
    bounds: MACRO_WORLD_BOUNDS,
    getCoastlineX,
    getBiomeWeights,
    getBaseElevation,
    getLakeFactor,
    getSubBiome,
    queryLake,
    queryRiver,
    queryRiversAt,
    queryRoute,
    queryBridgeApproach,
    querySettlementPlateau,
    samplePoint,
    greatCanyon,
    hiddenValley,
    lakes,
    rivers,
    waterfalls,
    tribalTerritories,
    nativeSettlements,
    landmarks,
    settlements,
    plateauEntries,
    railroads,
    trails,
    bridges
  };
}

/**
 * Shared Caravan Staging Yard world anchor for any settlement (used by both 3D town builders & npcWorldSim!).
 * Guarantees caravans always muster & disband cleanly inside open staging yards—never inside buildings.
 */
export function getSettlementStagingYard(s) {
  if (!s) return null;
  if (s.tier === 'port_city') {
    const isNorthern = s.id === 'cape_halcyon' || s.z < -2000;
    const yardSign = isNorthern ? -1 : 1;
    return {
      x: s.x - 73,
      z: s.z - 16 * yardSign,
      dirX: -0.96,
      dirZ: 0.28 * yardSign,
      rotY: isNorthern ? Math.PI : 0,
      tier: 'port_city'
    };
  }
  if (s.tier === 'railhead_town') {
    return {
      x: s.x - 54,
      z: s.z + 16,
      dirX: -0.94,
      dirZ: -0.34,
      rotY: Math.PI,
      tier: 'railhead_town'
    };
  }
  return {
    x: s.x - 34,
    z: s.z - 13,
    dirX: -0.95,
    dirZ: 0.30,
    rotY: 0,
    tier: 'frontier_settlement'
  };
}

let _cachedMacroWorld = null;
export function getMacroWorld() {
  if (!_cachedMacroWorld) {
    _cachedMacroWorld = createMacroWorld(DEFAULT_WORLD_SEED);
  }
  return _cachedMacroWorld;
}
