// Lightweight Connected Settlement Nav-Graph & Fast A* Pathfinder (<0.05 ms per query)
// Lets hydrated townsfolk follow real sidewalks, cross streets cleanly at intersections,
// reach docks/foundries/depots/liveries, and never get stuck walking straight into buildings!

const TIER_NAV_DEFS = {
  port_city: {
    // Nodes in settlement-local (x, z) coordinates matching portCityLayout.js streets & sidewalks!
    nodes: [
      /*  0 */ [-72, -6.6], // Westgate N sidewalk
      /*  1 */ [-58, -6.6], // Westgate Cross N
      /*  2 */ [-32, -6.6], // Outfitter N sidewalk
      /*  3 */ [ -4, -6.6], // Market Cross N
      /*  4 */ [ 14, -6.6], // Bank N sidewalk
      /*  5 */ [ 32, -6.6], // Iron Anchor Tavern N sidewalk
      /*  6 */ [ 48, -6.6], // Foundry Cross N
      /*  7 */ [ 68, -6.6], // Marshal Courthouse N sidewalk
      /*  8 */ [ 84, -6.6], // Harbor Promenade N

      /*  9 */ [-72,  6.6], // Livery S sidewalk
      /* 10 */ [-58,  6.6], // Westgate Cross S
      /* 11 */ [-32,  6.6], // South Market W
      /* 12 */ [ -4,  6.6], // Market Cross S
      /* 13 */ [ 14,  6.6], // South Market E
      /* 14 */ [ 32,  6.6], // South Plaza E
      /* 15 */ [ 48,  6.6], // Foundry Cross S
      /* 16 */ [ 68,  6.6], // South Harbor W
      /* 17 */ [ 84,  6.6], // Harbor Promenade S

      /* 18 */ [-58, -36.0], // Westgate / Rail Ave
      /* 19 */ [-18, -36.0], // Union Rail Depot Ave
      /* 20 */ [ -4, -36.0], // Market / Rail Ave
      /* 21 */ [ 48, -36.0], // Foundry / Rail Ave

      /* 22 */ [-58,  34.0], // Westgate / Mill St
      /* 23 */ [ -4,  34.0], // Market / Mill St
      /* 24 */ [ 48,  34.0], // Foundry / Mill St
      /* 25 */ [ 62,  34.0], // East Mill St

      /* 26 */ [ 86, -16.0], // North Pier Promenade
      /* 27 */ [ 86,  16.0], // South Pier Promenade
      /* 28 */ [-66, -14.0]  // Caravan Staging Yard
    ],
    edges: [
      // North Main Ave sidewalk
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8],
      // South Main Ave sidewalk
      [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15], [15, 16], [16, 17],
      // Clean crosswalks across Main Cobblestone Ave at intersections & plaza
      [1, 10], [3, 12], [6, 15], [8, 17],
      // North-South Cross Streets (Westgate -58, Market -4, Foundry +48)
      [1, 18], [3, 20], [6, 21],
      [10, 22], [12, 23], [15, 24],
      // North Rail Ave (-36) & South Mill St (+34)
      [18, 19], [19, 20], [20, 21],
      [22, 23], [23, 24], [24, 25],
      // Harbor piers & Westgate Caravan Yard
      [8, 26], [17, 27], [1, 28], [0, 28]
    ]
  },

  railhead_town: {
    nodes: [
      /*  0 */ [-34, -6.2],
      /*  1 */ [-20, -6.2],
      /*  2 */ [  0, -6.2],
      /*  3 */ [ 20, -6.2],
      /*  4 */ [ 34, -6.2],
      /*  5 */ [-34,  6.2],
      /*  6 */ [-20,  6.2],
      /*  7 */ [  0,  6.2],
      /*  8 */ [ 20,  6.2],
      /*  9 */ [ 34,  6.2],
      /* 10 */ [  0, -24.0],
      /* 11 */ [  0, -38.5], // Railhead Depot
      /* 12 */ [  0,  24.0], // South residential lane
      /* 13 */ [-26,  24.0],
      /* 14 */ [ 26,  24.0],
      /* 15 */ [-26, -24.0],
      /* 16 */ [ 26, -24.0]
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [5, 6], [6, 7], [7, 8], [8, 9],
      [0, 5], [2, 7], [4, 9],
      [2, 10], [10, 11], [10, 15], [10, 16],
      [7, 12], [12, 13], [12, 14]
    ]
  },

  frontier_settlement: {
    nodes: [
      /* 0 */ [-24, -5.8],
      /* 1 */ [-12, -5.8],
      /* 2 */ [  0, -5.8],
      /* 3 */ [ 12, -5.8],
      /* 4 */ [ 24, -5.8],
      /* 5 */ [-24,  5.8],
      /* 6 */ [-12,  5.8],
      /* 7 */ [  0,  5.8],
      /* 8 */ [ 12,  5.8],
      /* 9 */ [ 24,  5.8],
      /* 10 */ [ 0, -16.0],
      /* 11 */ [ 0,  16.0]
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [5, 6], [6, 7], [7, 8], [8, 9],
      [0, 5], [2, 7], [4, 9],
      [2, 10], [7, 11]
    ]
  },

  native_village: {
    nodes: [
      /* 0 */ [  0,   0], // Central campfire ring
      /* 1 */ [  8,  -6],
      /* 2 */ [ 10,   5],
      /* 3 */ [  2,  11],
      /* 4 */ [ -8,   8],
      /* 5 */ [-11,  -2],
      /* 6 */ [ -6, -10],
      /* 7 */ [  4, -10],
      /* 8 */ [ 17,   0],
      /* 9 */ [-17,   0],
      /* 10 */ [ 0,  17],
      /* 11 */ [ 0, -17]
    ],
    edges: [
      [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 1],
      [0, 1], [0, 3], [0, 5], [0, 7],
      [2, 8], [1, 8], [5, 9], [4, 9], [3, 10], [7, 11], [6, 11]
    ]
  }
};

// Precompute adjacency lists with Euclidean edge weights once at module load
const BUILT_GRAPHS = {};
for (const [tierKey, def] of Object.entries(TIER_NAV_DEFS)) {
  const n = def.nodes.length;
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < def.edges.length; i++) {
    const [a, b] = def.edges[i];
    const dist = Math.hypot(def.nodes[a][0] - def.nodes[b][0], def.nodes[a][1] - def.nodes[b][1]);
    adj[a].push({ to: b, cost: dist });
    adj[b].push({ to: a, cost: dist });
  }
  BUILT_GRAPHS[tierKey] = { nodes: def.nodes, adj };
}

export function getNavGraphForLocation(locationMeta) {
  if (!locationMeta) return BUILT_GRAPHS.frontier_settlement;
  if (locationMeta.isNative || locationMeta.tribe) return BUILT_GRAPHS.native_village;
  if (locationMeta.tier === 'port_city') return BUILT_GRAPHS.port_city;
  if (locationMeta.tier === 'railhead_town') return BUILT_GRAPHS.railhead_town;
  return BUILT_GRAPHS.frontier_settlement;
}

function findClosestNode(graph, lx, lz) {
  let best = 0;
  let bestDistSq = Infinity;
  const nodes = graph.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const dx = nodes[i][0] - lx;
    const dz = nodes[i][1] - lz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = i;
    }
  }
  return best;
}

/**
 * Computes a world-space waypoint path [{ x, z }, ...] from (startX, startZ) to (goalX, goalZ)
 * using A* on the settlement's connected street/sidewalk nav-graph.
 */
export function findSettlementPath(locationMeta, startX, startZ, goalX, goalZ) {
  const ox = locationMeta.x;
  const oz = locationMeta.z;
  const directDist = Math.hypot(goalX - startX, goalZ - startZ);
  // Short same-sidewalk move (< 7m) doesn't need graph routing
  if (directDist < 7.0) {
    return [{ x: goalX, z: goalZ }];
  }

  const graph = getNavGraphForLocation(locationMeta);
  const startNode = findClosestNode(graph, startX - ox, startZ - oz);
  const goalNode = findClosestNode(graph, goalX - ox, goalZ - oz);

  if (startNode === goalNode) {
    return [{ x: goalX, z: goalZ }];
  }

  const n = graph.nodes.length;
  const gScore = new Float32Array(n).fill(Infinity);
  const fScore = new Float32Array(n).fill(Infinity);
  const cameFrom = new Int16Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const open = [startNode];

  const goalPt = graph.nodes[goalNode];
  gScore[startNode] = 0;
  fScore[startNode] = Math.hypot(graph.nodes[startNode][0] - goalPt[0], graph.nodes[startNode][1] - goalPt[1]);

  while (open.length > 0) {
    // Pick lowest fScore node from tiny open set (<30 nodes)
    let bestOpenIdx = 0;
    let bestF = fScore[open[0]];
    for (let i = 1; i < open.length; i++) {
      const f = fScore[open[i]];
      if (f < bestF) {
        bestF = f;
        bestOpenIdx = i;
      }
    }
    const current = open[bestOpenIdx];
    open[bestOpenIdx] = open[open.length - 1];
    open.pop();

    if (current === goalNode) {
      const rev = [];
      let cur = goalNode;
      while (cur !== -1) {
        rev.push(cur);
        cur = cameFrom[cur];
      }
      const path = [];
      for (let i = rev.length - 1; i >= 0; i--) {
        const pt = graph.nodes[rev[i]];
        // Skip first node if we are already closer to the second node (no awkward backtracking!)
        if (i === rev.length - 1 && rev.length > 1) {
          const nextPt = graph.nodes[rev[i - 1]];
          const d0 = Math.hypot(startX - (ox + pt[0]), startZ - (oz + pt[1]));
          const d1 = Math.hypot(startX - (ox + nextPt[0]), startZ - (oz + nextPt[1]));
          if (d1 < d0) continue;
        }
        path.push({ x: ox + pt[0], z: oz + pt[1] });
      }
      path.push({ x: goalX, z: goalZ });
      return path;
    }

    closed[current] = 1;
    const neighbors = graph.adj[current];
    for (let i = 0; i < neighbors.length; i++) {
      const nb = neighbors[i];
      if (closed[nb.to]) continue;
      const tentativeG = gScore[current] + nb.cost;
      if (tentativeG < gScore[nb.to]) {
        cameFrom[nb.to] = current;
        gScore[nb.to] = tentativeG;
        const np = graph.nodes[nb.to];
        fScore[nb.to] = tentativeG + Math.hypot(np[0] - goalPt[0], np[1] - goalPt[1]);
        if (!open.includes(nb.to)) open.push(nb.to);
      }
    }
  }

  return [{ x: goalX, z: goalZ }];
}
