// Pre-baked Frontier Route Graph & Water-Safe Patrol Circuits built directly from macroWorld.js
// - Caravans, Marshals & Cattle Drives follow the EXACT surveyed roads in `macroWorld.trails`
//   (guaranteed dry land, town Main St entrances, and real river bridges!).
// - Wilderness loops (Native patrols, lone miners, outlaw bands) are automatically subdivided
//   and clamped clear of the Atlantic Ocean, all 7 lakes, and non-bridge river channels!

/**
 * Chaikin corner-cutting subdivision so sharp polyline turns become gradual, natural curves
 * for BOTH caravans AND wide open-plains cattle drives!
 */
export function smoothPolylineRoute(rawPoints, iterations = 2, isLoop = false) {
  if (!rawPoints || rawPoints.length < 3) return rawPoints || [];
  let pts = rawPoints.map((p) => [p[0], p[1]]);
  for (let it = 0; it < iterations; it++) {
    const next = [];
    const n = pts.length;
    if (isLoop) {
      const closed = Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) < 1.0;
      const count = closed ? n - 1 : n;
      for (let i = 0; i < count; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % count];
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      if (next.length > 0) next.push([next[0][0], next[0][1]]);
    } else {
      next.push([pts[0][0], pts[0][1]]);
      for (let i = 0; i < n - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (i > 0) next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        if (i < n - 2) next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      next.push([pts[n - 1][0], pts[n - 1][1]]);
    }
    pts = next;
  }
  return pts;
}

export function buildPolylineRoute(id, rawPoints, meta = {}) {
  const shouldSmooth = meta.smooth !== false && rawPoints && rawPoints.length >= 3;
  const points = shouldSmooth
    ? smoothPolylineRoute(rawPoints, meta.smoothIterations ?? 2, Boolean(meta.isLoop))
    : (rawPoints || []);
  const cumLen = new Float32Array(points.length);
  let totalLen = 0;
  cumLen[0] = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][1] - points[i - 1][1];
    totalLen += Math.hypot(dx, dz);
    cumLen[i] = totalLen;
  }
  return {
    id,
    points,
    cumLen,
    totalLen: Math.max(1, totalLen),
    ...meta
  };
}

/**
 * Generates a wide, unmarked open-plains cattle drive corridor between two frontier points,
 * arcing deliberately away from narrow main caravan roads while keeping strictly on dry land!
 */
export function generatePlainsCattleRoute(id, fromPt, toPt, macroWorld, { lateralOffset = 420, isLoop = false, pingPong = false, label = 'Open Plains Range' } = {}) {
  const dx = toPt[0] - fromPt[0];
  const dz = toPt[1] - fromPt[1];
  const dist = Math.hypot(dx, dz) || 1;
  // Perpendicular sweep across open grassland off the surveyed caravan road
  const px = -dz / dist;
  const pz = dx / dist;
  const raw = [
    [fromPt[0], fromPt[1]],
    [fromPt[0] + dx * 0.22 + px * lateralOffset * 0.65, fromPt[1] + dz * 0.22 + pz * lateralOffset * 0.65],
    [fromPt[0] + dx * 0.50 + px * lateralOffset, fromPt[1] + dz * 0.50 + pz * lateralOffset],
    [fromPt[0] + dx * 0.78 + px * lateralOffset * 0.55, fromPt[1] + dz * 0.78 + pz * lateralOffset * 0.55],
    [toPt[0], toPt[1]]
  ];
  const safePts = sanitizeWildernessPolyline(raw, macroWorld, isLoop);
  return buildPolylineRoute(id, safePts, {
    label,
    isLoop,
    pingPong,
    isOpenPlains: true,
    smoothIterations: 2
  });
}

/**
 * Ensures any (x, z) point sits strictly on dry land:
 * - Safely inland of the Atlantic coastline
 * - Outside all 7 natural lake basins (pushed cleanly onto the shore)
 * - Clear of deep river channels unless at a surveyed road bridge
 */
export function nudgeToDryLand(x, z, macroWorld, { allowBridges = true } = {}) {
  let nx = x;
  let nz = z;

  // 1. Keep strictly west of the Atlantic coastline
  const maxLandX = macroWorld.getCoastlineX(nz) - 240;
  if (nx > maxLandX) nx = maxLandX;

  // 2. Keep clear of all 7 natural lakes
  for (let i = 0; i < macroWorld.lakes.length; i++) {
    const lake = macroWorld.lakes[i];
    const lf = macroWorld.getLakeFactor(nx, nz, lake);
    if (lf.normDist < 1.24) {
      const dx = nx - lake.cx;
      const dz = nz - lake.cz;
      const len = Math.hypot(dx, dz) || 1;
      const pushScale = (1.30 / Math.max(0.25, lf.normDist));
      nx = lake.cx + (dx / len) * Math.max(lake.rx * 1.28, len * pushScale);
      nz = lake.cz + (dz / len) * Math.max(lake.rz * 1.28, len * pushScale);
    }
  }

  // 3. Keep wilderness paths out of deep river water (unless crossing on a real road bridge)
  const rev = macroWorld.queryRiver(nx, nz);
  if (rev && !rev.inLake && rev.dist < rev.halfWidth + 55) {
    let nearBridge = false;
    if (allowBridges && macroWorld.bridges) {
      for (let b = 0; b < macroWorld.bridges.length; b++) {
        const br = macroWorld.bridges[b];
        if (!br.isRail && Math.hypot(nx - br.x, nz - br.z) < 95) {
          nearBridge = true;
          break;
        }
      }
    }
    if (!nearBridge) {
      const push = rev.halfWidth + 72 - rev.dist;
      // Push perpendicular away from river centerline toward nearest dry bank
      const pts = rev.river.points;
      let bestIdx = 0;
      let bestD = Infinity;
      for (let k = 0; k < pts.length; k++) {
        const d = Math.hypot(nx - pts[k].x, nz - pts[k].z);
        if (d < bestD) { bestD = d; bestIdx = k; }
      }
      const rp = pts[bestIdx];
      const ox = nx - rp.x;
      const oz = nz - rp.z;
      const olen = Math.hypot(ox, oz) || 1;
      nx += (ox / olen) * push;
      nz += (oz / olen) * push;
    }
  }

  // Final coastline clamp after any river/lake deflection
  const finalMaxX = macroWorld.getCoastlineX(nz) - 220;
  if (nx > finalMaxX) nx = finalMaxX;

  return [nx, nz];
}

/**
 * Subdivides a wilderness polyline into ~260m steps and pushes every sample onto dry land
 * so patrol loops NEVER cross lakes, bays, or river water!
 */
export function sanitizeWildernessPolyline(rawPoints, macroWorld, isLoop = true) {
  const out = [];
  for (let i = 0; i < rawPoints.length - 1; i++) {
    const a = rawPoints[i];
    const b = rawPoints[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(segLen / 280));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      out.push(nudgeToDryLand(x, z, macroWorld, { allowBridges: true }));
    }
  }
  const last = rawPoints[rawPoints.length - 1];
  out.push(isLoop && out.length > 0 ? out[0] : nudgeToDryLand(last[0], last[1], macroWorld, { allowBridges: true }));
  return out;
}

/**
 * Projects any world (x, z) point onto the closest normalized progress t in [0, 1] along a route polyline.
 * Prevents player-driven caravan wagons from snapping backwards when handing reins back to the NPC driver!
 */
export function projectPointOntoRouteProgress(route, x, z) {
  if (!route || !route.points || route.points.length < 2) return 0;
  const pts = route.points;
  const cum = route.cumLen;
  let bestDistSq = Infinity;
  let bestArcLen = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    let u = 0;
    if (lenSq > 0.0001) {
      u = ((x - ax) * abx + (z - az) * abz) / lenSq;
      if (u < 0) u = 0;
      else if (u > 1) u = 1;
    }
    const px = ax + abx * u;
    const pz = az + abz * u;
    const dx = x - px;
    const dz = z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestArcLen = cum[i] + Math.sqrt(lenSq) * u;
    }
  }
  return Math.max(0, Math.min(1, bestArcLen / Math.max(1, route.totalLen)));
}

function samplePositionOnly(route, targetDist) {
  const pts = route.points;
  const n = pts.length;
  const cum = route.cumLen;
  const d = targetDist <= 0 ? 0 : targetDist >= route.totalLen ? route.totalLen : targetDist;
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const segStart = cum[lo];
  const segLen = Math.max(0.001, cum[lo + 1] - segStart);
  const localT = (d - segStart) / segLen;
  return [
    pts[lo][0] + (pts[lo + 1][0] - pts[lo][0]) * localT,
    pts[lo][1] + (pts[lo + 1][1] - pts[lo][1]) * localT
  ];
}

/**
 * Samples world (x, z) and GRADUALLY SMOOTHED unit heading (dirX, dirZ) at normalized progress t in [0, 1].
 * Uses a ±28m lookahead chord so caravans, wagons, and cattle herds turn smoothly BEFORE and THROUGH bends!
 */
export function sampleRouteAt(route, progress, out = { x: 0, z: 0, dirX: 1, dirZ: 0 }) {
  const pts = route.points;
  const n = pts.length;
  if (n === 0) return out;
  if (n === 1) {
    out.x = pts[0][0];
    out.z = pts[0][1];
    out.dirX = 1;
    out.dirZ = 0;
    return out;
  }

  const clamped = progress <= 0 ? 0 : progress >= 1 ? 1 : progress;
  const targetDist = clamped * route.totalLen;
  const [cx, cz] = samplePositionOnly(route, targetDist);
  out.x = cx;
  out.z = cz;

  // Smooth lookahead chord eliminates abrupt heading snaps at polyline vertices!
  const span = Math.min(32, route.totalLen * 0.08);
  const backD = route.isLoop
    ? ((targetDist - span) % route.totalLen + route.totalLen) % route.totalLen
    : Math.max(0, targetDist - span);
  const fwdD = route.isLoop
    ? (targetDist + span) % route.totalLen
    : Math.min(route.totalLen, targetDist + span);
  const [bx, bz] = samplePositionOnly(route, backD);
  const [fx, fz] = samplePositionOnly(route, fwdD);
  const ddx = fx - bx;
  const ddz = fz - bz;
  const dLen = Math.hypot(ddx, ddz);
  if (dLen > 0.001) {
    out.dirX = ddx / dLen;
    out.dirZ = ddz / dLen;
  } else {
    out.dirX = 1;
    out.dirZ = 0;
  }
  return out;
}

/**
 * Automatically slices macroWorld's exact surveyed `trails` into settlement-to-settlement
 * road segments so caravans and marshals follow REAL roads & bridges pixel-for-pixel!
 */
function extractSurveyedRoadGraph(macroWorld) {
  const settlements = macroWorld.settlements;
  const settlementRoutes = [];
  const outgoingByLocation = new Map();
  const seenPairs = new Set();

  const registerPair = (fromS, toS, pts, kind) => {
    if (!fromS || !toS || fromS.id === toS.id || pts.length < 2) return;
    const key = fromS.id < toS.id ? `${fromS.id}__${toS.id}` : `${toS.id}__${fromS.id}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);

    const fwd = buildPolylineRoute(`${fromS.id}_to_${toS.id}`, pts, {
      fromId: fromS.id,
      toId: toS.id,
      kind,
      westward: toS.x < fromS.x
    });
    const rev = buildPolylineRoute(`${toS.id}_to_${fromS.id}`, [...pts].reverse(), {
      fromId: toS.id,
      toId: fromS.id,
      kind,
      westward: fromS.x < toS.x
    });

    settlementRoutes.push(fwd, rev);
    if (!outgoingByLocation.has(fromS.id)) outgoingByLocation.set(fromS.id, []);
    if (!outgoingByLocation.has(toS.id)) outgoingByLocation.set(toS.id, []);
    outgoingByLocation.get(fromS.id).push(fwd);
    outgoingByLocation.get(toS.id).push(rev);
  };

  for (let tIdx = 0; tIdx < macroWorld.trails.length; tIdx++) {
    const trail = macroWorld.trails[tIdx];
    if (!trail || trail.length < 2) continue;

    // Find every settlement touched by this trail in order along the polyline
    const stops = [];
    for (let i = 0; i < trail.length; i++) {
      const [vx, vz] = trail[i];
      for (let sIdx = 0; sIdx < settlements.length; sIdx++) {
        const s = settlements[sIdx];
        const d = Math.hypot(vx - s.x, vz - s.z);
        if (d <= 210) {
          const prev = stops.length > 0 ? stops[stops.length - 1] : null;
          if (prev && prev.s.id === s.id) {
            // Keep the vertex index closest to this settlement's center
            if (d < prev.dist) {
              prev.idx = i;
              prev.dist = d;
            }
          } else {
            stops.push({ s, idx: i, dist: d });
          }
        }
      }
    }

    // Slice exact trail waypoints between each consecutive pair of settlements
    for (let k = 0; k < stops.length - 1; k++) {
      const a = stops[k];
      const b = stops[k + 1];
      if (a.s.id === b.s.id) continue;
      const slice = trail.slice(a.idx, b.idx + 1).map((p) => [p[0], p[1]]);
      // Anchor endpoints cleanly to town centers/Main St
      if (Math.hypot(slice[0][0] - a.s.x, slice[0][1] - a.s.z) > 15) {
        slice.unshift([a.s.x, a.s.z]);
      }
      if (Math.hypot(slice[slice.length - 1][0] - b.s.x, slice[slice.length - 1][1] - b.s.z) > 15) {
        slice.push([b.s.x, b.s.z]);
      }
      registerPair(a.s, b.s, slice, tIdx === 0 ? 'highway' : tIdx === 1 ? 'coastal' : 'frontier_trail');
    }
  }

  return { settlementRoutes, outgoingByLocation };
}

/**
 * Builds a complete, water-safe frontier route catalog from macroWorld.
 */
export function buildFrontierRouteCatalog(macroWorld) {
  const byId = new Map();
  for (let i = 0; i < macroWorld.settlements.length; i++) {
    const s = macroWorld.settlements[i];
    byId.set(s.id, { ...s, locIndex: i, isNative: false });
  }
  const nativeOffset = macroWorld.settlements.length;
  for (let i = 0; i < macroWorld.nativeSettlements.length; i++) {
    const ns = macroWorld.nativeSettlements[i];
    byId.set(ns.id, { ...ns, locIndex: nativeOffset + i, isNative: true });
  }

  // 1. Exact Surveyed Colonial Roads & Migration Trails (zero water crossings!)
  const { settlementRoutes, outgoingByLocation } = extractSurveyedRoadGraph(macroWorld);

  // 2. Native American Tribal Patrol & Hunting Circuits (water-safe land loops around each Native village!)
  const nativePatrolRoutes = macroWorld.nativeSettlements.map((ns, idx) => {
    const rx = 1800 + (idx % 2) * 550;
    const rz = 1600 + ((idx + 1) % 2) * 500;
    const rawPts = [
      [ns.x, ns.z],
      [ns.x + rx * 0.65, ns.z - rz * 0.42],
      [ns.x + rx * 0.22, ns.z - rz * 0.85],
      [ns.x - rx * 0.62, ns.z - rz * 0.30],
      [ns.x - rx * 0.48, ns.z + rz * 0.58],
      [ns.x + rx * 0.35, ns.z + rz * 0.48],
      [ns.x, ns.z]
    ];
    const safePts = sanitizeWildernessPolyline(rawPts, macroWorld, true);
    return buildPolylineRoute(`native_patrol_${ns.id}`, safePts, {
      homeId: ns.id,
      homeName: ns.name,
      tribe: ns.tribe,
      isLoop: true
    });
  });

  // 3. Open-Plains Cowboy Cattle Drive Corridors (unmarked sweeping grasslands OFF the main caravan roads!)
  const cowboyRoutes = [
    generatePlainsCattleRoute(
      'cattle_drive_spur_to_prairie',
      [-11600, 8400],
      [-15600, 4200],
      macroWorld,
      { lateralOffset: 620, pingPong: true, label: 'Broken Spur → Prairie Crossing Range' }
    ),
    generatePlainsCattleRoute(
      'cattle_drive_prairie_to_redwater',
      [-15600, 4200],
      [-16100, -1680],
      macroWorld,
      { lateralOffset: -740, pingPong: true, label: 'Prairie Crossing → Redwater Stockyards' }
    ),
    buildPolylineRoute('cattle_longhorn_range', sanitizeWildernessPolyline([
      [-11600, 8400], [-13900, 9900], [-17100, 8200], [-16200, 3900], [-12100, 4800], [-11600, 8400]
    ], macroWorld, true), { label: 'Open Plains Longhorn Range', isLoop: true, isOpenPlains: true }),
    buildPolylineRoute('cattle_borderlands', sanitizeWildernessPolyline([
      [-3100, 3100], [-5200, 3400], [-5600, 1400], [-3300, 1100], [-3100, 3100]
    ], macroWorld, true), { label: 'Borderlands Grazing Sweep', isLoop: true, isOpenPlains: true })
  ];

  // 4. Lone Miner & Prospector Routes (dry mountain ridges, rims & gold creeks)
  const minerRoutes = [
    buildPolylineRoute('miner_silverpeak_north', sanitizeWildernessPolyline([
      [-31200, -5100], [-28800, -7200], [-25800, -6100], [-27400, -3900], [-31200, -5100]
    ], macroWorld, true), { label: 'Silverpeak Gold Creeks', isLoop: true }),
    buildPolylineRoute('miner_highpass_gorge', sanitizeWildernessPolyline([
      [-33400, 2400], [-29600, 3200], [-27800, 1900], [-30400, 1200], [-33400, 2400]
    ], macroWorld, true), { label: 'Highpass Ridge', isLoop: true }),
    buildPolylineRoute('miner_border_creeks', sanitizeWildernessPolyline([
      [-4400, -620], [-6100, -1800], [-8100, -1160], [-6400, 200], [-4400, -620]
    ], macroWorld, true), { label: 'Borderland Creeks', isLoop: true })
  ];

  // 5. Outlaw Roaming & Canyon Patrol Loops (water-safe dry backroads & badlands!)
  const outlawRoutes = [
    buildPolylineRoute('outlaw_badlands_loop', sanitizeWildernessPolyline([
      [-23600, 7200], [-19800, 5600], [-18200, 3800], [-21600, 3200], [-25800, 5200], [-23600, 7200]
    ], macroWorld, true), { label: 'Red-Rock Badlands', isLoop: true }),
    buildPolylineRoute('outlaw_plains_hollows', sanitizeWildernessPolyline([
      [-12400, -2400], [-9600, -1400], [-8400, 1000], [-11200, 2400], [-14200, 200], [-12400, -2400]
    ], macroWorld, true), { label: 'Plains Hollows', isLoop: true }),
    buildPolylineRoute('outlaw_eastern_foothills', sanitizeWildernessPolyline([
      [-3100, -2400], [-1800, -1300], [-2600, 600], [-4200, 400], [-4100, -1600], [-3100, -2400]
    ], macroWorld, true), { label: 'Eastern Foothills', isLoop: true }),
    buildPolylineRoute('outlaw_timber_shadows', sanitizeWildernessPolyline([
      [-13600, -8200], [-10800, -6400], [-13200, -4800], [-17400, -5800], [-16400, -7800], [-13600, -8200]
    ], macroWorld, true), { label: 'Northern Timberlands', isLoop: true })
  ];

  return {
    byId,
    settlementRoutes,
    outgoingByLocation,
    nativePatrolRoutes,
    cowboyRoutes,
    minerRoutes,
    outlawRoutes
  };
}
