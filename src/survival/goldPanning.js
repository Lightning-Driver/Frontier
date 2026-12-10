// Specific Frontier Gold Panning Claims, 3D Placer Claim Landmarks & River Shallows Detection
// Grounded directly onto real river banks & waterfall plunge bars across the 40 km x 25 km Macro World.

import * as THREE from 'three';
import { getMacroWorld } from '../world/macroWorld.js';
import { getTerrainHeight } from '../world/terrain.js';
import { createSignTexture } from '../world/textures.js';
import { getItemDef } from './itemCatalog.js';

// 12 Curated Frontier Placer Gold Claims — from an easy Starter Claim outside Port Merrick
// all the way to Motherlode Mountain Headwaters in the far West!
const CLAIM_BLUEPRINTS = [
  {
    id: 'merrick_falls_bar',
    name: 'Merrick Falls Plunge Bar',
    riverId: 'eastern_river',
    targetX: 60,
    targetZ: -158,
    richness: 1.05,
    tierLabel: 'Starter Claim',
    maxPans: 10,
    side: 1,
    hint: 'Just northwest of Port Merrick below Merrick Highland Falls.'
  },
  {
    id: 'alder_fork_shoal',
    name: 'Alder Fork Gravel Shoal',
    riverId: 'eastern_river',
    u: 0.24,
    richness: 1.25,
    tierLabel: 'Moderate Placer',
    maxPans: 10,
    side: -1,
    hint: 'Upstream along the Eastern River toward Alder Pond.'
  },
  {
    id: 'clearwater_sandbar',
    name: 'Clearwater Basin Sandbar',
    riverId: 'canyon_rio',
    u: 0.72,
    richness: 1.45,
    tierLabel: 'Good Placer',
    maxPans: 11,
    side: 1,
    hint: 'Southern river bend near Clearwater Basin.'
  },
  {
    id: 'timberline_bend',
    name: 'Timberline Bend Gravel Bar',
    riverId: 'timberline_stream',
    u: 0.56,
    richness: 1.65,
    tierLabel: 'Good Placer',
    maxPans: 11,
    side: 1,
    hint: 'Deep inside the Northern Timberlands logging valley.'
  },
  {
    id: 'redwater_oxbow',
    name: 'Redwater Flats Oxbow',
    riverId: 'redwater_river',
    u: 0.62,
    richness: 1.85,
    tierLabel: 'Rich Placer',
    maxPans: 12,
    side: -1,
    hint: 'Wide Great Plains meander where gold silt settles.'
  },
  {
    id: 'canyon_mirror_wash',
    name: 'Canyon Mirror Gold Wash',
    riverId: 'canyon_rio',
    u: 0.36,
    richness: 2.05,
    tierLabel: 'Rich Placer',
    maxPans: 12,
    side: -1,
    hint: 'Sun-baked red gravel shoal along Rio Colorado Wash.'
  },
  {
    id: 'scarlet_gorge_sluice',
    name: 'Scarlet Gorge Sluice Bend',
    riverId: 'scarlet_creek',
    u: 0.45,
    richness: 2.35,
    tierLabel: 'Very Rich Vein',
    maxPans: 13,
    side: 1,
    hint: 'At the bottom of Scarlet Gorge where flash floods trap nuggets.'
  },
  {
    id: 'emerald_veil_basin',
    name: 'Emerald Veil Plunge Basin',
    riverId: 'redwater_river',
    u: 0.28,
    richness: 2.6,
    tierLabel: 'Very Rich Vein',
    maxPans: 13,
    side: 1,
    hint: 'Tucked inside hidden Emerald Veil Valley.'
  },
  {
    id: 'timberline_headwaters',
    name: 'Pinecrest High Creek',
    riverId: 'timberline_stream',
    u: 0.14,
    richness: 2.2,
    tierLabel: 'Very Rich Vein',
    maxPans: 12,
    side: -1,
    hint: 'Northern spruce headwaters near the alpine slope.'
  },
  {
    id: 'silverpeak_rapids',
    name: 'Silverpeak Lower Rapids',
    riverId: 'silver_fork',
    u: 0.54,
    richness: 2.85,
    tierLabel: 'Bonanza Claim',
    maxPans: 14,
    side: 1,
    hint: 'Swift mountain runoff carving straight through quartz ledges.'
  },
  {
    id: 'silverwater_tarn_head',
    name: 'Silverwater Tarn Headwaters',
    riverId: 'silver_fork',
    u: 0.12,
    richness: 3.3,
    tierLabel: 'Motherlode',
    maxPans: 14,
    side: -1,
    hint: 'Icy mountain source of Silverpeak Fork — bring a warm coat!'
  },
  {
    id: 'redwater_motherlode',
    name: 'Redwater High Motherlode',
    riverId: 'redwater_river',
    u: 0.08,
    richness: 3.55,
    tierLabel: 'Motherlode',
    maxPans: 15,
    side: 1,
    hint: 'Far western alpine peaks — richest raw nuggets in the 40 km frontier.'
  }
];

function resolveClaimsFromMacroWorld() {
  const mw = getMacroWorld();
  const riverById = new Map();
  for (const r of mw.rivers) riverById.set(r.id, r);

  const claims = [];
  for (const bp of CLAIM_BLUEPRINTS) {
    const river = riverById.get(bp.riverId);
    if (!river || !river.points || river.points.length < 3) continue;

    // Locate target point along river polyline (either by exact nearest targetX/Z or normalized u)
    let idx = 1;
    if (typeof bp.targetX === 'number' && typeof bp.targetZ === 'number') {
      let bestDist = Infinity;
      for (let i = 1; i < river.points.length - 1; i++) {
        const p = river.points[i];
        const d = Math.hypot(p.x - bp.targetX, p.z - bp.targetZ);
        if (d < bestDist) {
          bestDist = d;
          idx = i;
        }
      }
    } else {
      let bestDU = Infinity;
      for (let i = 1; i < river.points.length - 1; i++) {
        const du = Math.abs((river.points[i].u ?? i / river.points.length) - bp.u);
        if (du < bestDU) {
          bestDU = du;
          idx = i;
        }
      }
    }

    const pt = river.points[idx];
    const prev = river.points[Math.max(0, idx - 1)];
    const next = river.points[Math.min(river.points.length - 1, idx + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Perpendicular bank vector
    const nx = -tz * (bp.side || 1);
    const nz = tx * (bp.side || 1);

    const bankOffset = (pt.halfWidth || 10) * 0.88 + 1.8;
    const cx = pt.x + nx * bankOffset;
    const cz = pt.z + nz * bankOffset;
    const waterEdgeX = pt.x + nx * ((pt.halfWidth || 10) * 0.65);
    const waterEdgeZ = pt.z + nz * ((pt.halfWidth || 10) * 0.65);

    claims.push({
      ...bp,
      riverName: river.name,
      x: cx,
      z: cz,
      waterX: waterEdgeX,
      waterZ: waterEdgeZ,
      waterY: pt.waterY,
      bankNormalX: nx,
      bankNormalZ: nz,
      remainingRichPans: bp.maxPans,
      radius: 14.5
    });
  }
  return claims;
}

let _cachedClaims = null;
export function getGoldPanningClaims() {
  if (!_cachedClaims) {
    _cachedClaims = resolveClaimsFromMacroWorld();
  }
  return _cachedClaims;
}

/**
 * Builds a stylized 1865 Prospector's Placer Claim visual landmark:
 * - Wooden claim stake & painted timber sign
 * - Weathered wooden sluice trough & gravel boulders
 * - Glistening golden sparkle particles over the shallow water edge
 */
function buildClaimLandmarkMesh(claim, sharedMats) {
  const g = new THREE.Group();
  const baseY = getTerrainHeight(claim.x, claim.z);
  g.position.set(claim.x, baseY, claim.z);
  const faceYaw = Math.atan2(-claim.bankNormalX, -claim.bankNormalZ);
  g.rotation.y = faceYaw;

  const woodDark = sharedMats?.woodDark || new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.92, flatShading: true });
  const woodWarm = sharedMats?.woodWarm || new THREE.MeshStandardMaterial({ color: 0x8f6642, roughness: 0.9, flatShading: true });
  const iron = sharedMats?.iron || new THREE.MeshStandardMaterial({ color: 0x45454a, roughness: 0.72, metalness: 0.4 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7d6a, roughness: 0.95, flatShading: true });

  // 1. Claim Stake & Painted Signboard
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.14), woodDark);
  post.position.set(0, 0.9, 0);
  post.castShadow = true;
  g.add(post);

  const signTex = createSignTexture(claim.name, `${claim.tierLabel} · Gold Claim`, {
    bg: '#2b1e13',
    border: '#e5b85c',
    text: '#fcecc8'
  });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.56, 0.08), [
    woodDark, woodDark, woodDark, woodDark, signMat, signMat
  ]);
  board.position.set(0, 1.56, 0);
  board.castShadow = true;
  g.add(board);

  // 2. Propped Wooden Sluice Box (angled down toward the river!)
  const sluice = new THREE.Group();
  sluice.position.set(1.35, 0.25, 0.85);
  sluice.rotation.set(0.24, -0.35, 0);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 2.2), woodWarm);
  sluice.add(bed);
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 2.2), woodDark);
  sideL.position.set(-0.27, 0.11, 0);
  sluice.add(sideL);
  const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 2.2), woodDark);
  sideR.position.set(0.27, 0.11, 0);
  sluice.add(sideR);
  for (let r = -0.8; r <= 0.8; r += 0.28) {
    const riffle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.05), woodDark);
    riffle.position.set(0, 0.05, r);
    sluice.add(riffle);
  }
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.65, 0.09), woodDark);
  leg.position.set(0, -0.25, -0.78);
  sluice.add(leg);
  g.add(sluice);

  // 3. Prospector Iron Pan & Pick resting beside river gravel rocks
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.08, 12), iron);
  pan.position.set(-0.85, 0.08, 0.55);
  pan.rotation.z = 0.25;
  g.add(pan);

  for (let i = 0; i < 4; i++) {
    const rad = 0.22 + (i % 3) * 0.14;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), rockMat);
    rock.position.set(-1.1 + i * 0.75, rad * 0.45, 0.95 + (i % 2) * 0.5);
    rock.scale.set(1.2, 0.65, 1.0);
    g.add(rock);
  }

  // 4. Subtle Glistening Gold-Fleck Water Glints in the nearby shallows
  const glintGeo = new THREE.OctahedronGeometry(0.075, 0);
  const glintMat = new THREE.MeshStandardMaterial({
    color: 0xffd75e,
    emissive: 0xffb830,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.85
  });
  const glints = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(glintGeo, glintMat);
    const lx = -1.6 + i * 0.68;
    const lz = 1.95 + Math.sin(i * 1.9) * 0.85;
    m.position.set(lx, 0.28, lz);
    g.add(m);
    glints.push({ mesh: m, phase: i * 1.15, baseY: 0.28 });
  }

  return { group: g, glints };
}

export function createGoldPanningSystem({ scene, sharedMats, survivalState }) {
  const claims = getGoldPanningClaims();
  const root = new THREE.Group();
  root.name = 'GoldPanningClaims';
  scene.add(root);

  const builtVisuals = new Map();
  let _elapsed = 0;

  /**
   * Checks if the player is standing near a specific Gold Claim OR any shallow river/creek bank.
   * Returns `{ kind: 'claim' | 'river_bank', name, tierLabel, richness, claim?, riverName }` or null.
   */
  function queryPanningSpot(pos) {
    // 1. Priority: Specific Named Gold Claims
    for (let i = 0; i < claims.length; i++) {
      const c = claims[i];
      const d = Math.hypot(pos.x - c.x, pos.z - c.z);
      const dw = Math.hypot(pos.x - c.waterX, pos.z - c.waterZ);
      if (d <= c.radius || dw <= c.radius) {
        const depleted = c.remainingRichPans <= 0;
        return {
          kind: 'claim',
          id: c.id,
          name: c.name,
          riverName: c.riverName,
          tierLabel: depleted ? 'Worked Thin (Replenishing)' : c.tierLabel,
          richness: depleted ? Math.max(0.55, c.richness * 0.35) : c.richness,
          remainingRichPans: c.remainingRichPans,
          maxPans: c.maxPans,
          claim: c
        };
      }
    }

    // 2. Any Frontier River or Creek Bank (trace placer panning anywhere along running water!)
    const mw = getMacroWorld();
    const river = mw.queryRiver(pos.x, pos.z);
    if (river) {
      const hw = river.halfWidth || 10;
      if (river.dist <= hw + 5.5) {
        const info = mw.samplePoint(pos.x, pos.z);
        const biomeId = info.biome?.id || 'easternSeaboard';
        const biomeBonus =
          biomeId === 'mountainRidges' ? 1.25 :
          biomeId === 'redRockMesas' ? 0.95 :
          biomeId === 'denseForest' ? 0.8 :
          biomeId === 'greatPlains' ? 0.72 : 0.5;
        return {
          kind: 'river_bank',
          id: `river_${river.river?.id || 'stream'}`,
          name: `${river.river?.name || 'Frontier Creek'} Shallows`,
          riverName: river.river?.name || 'Frontier Creek',
          tierLabel: biomeBonus >= 1.0 ? 'Wild Mountain Stream' : 'Trace River Silt',
          richness: biomeBonus,
          remainingRichPans: 99,
          maxPans: 99,
          claim: null
        };
      }
    }

    return null;
  }

  /**
   * Checks if player is near any fresh water (river, lake, or settlement well) to refill canteen / drink.
   */
  function queryFreshWaterSource(pos) {
    const mw = getMacroWorld();
    const river = mw.queryRiver(pos.x, pos.z);
    if (river && river.dist <= (river.halfWidth || 10) + 5.5) {
      return { name: river.river?.name || 'River' };
    }
    const lake = mw.queryLake(pos.x, pos.z);
    if (lake && lake.normDist <= 1.06) {
      return { name: lake.lake?.name || 'Lake' };
    }
    // Check settlement town squares (wells & water pumps)
    for (let i = 0; i < mw.settlements.length; i++) {
      const s = mw.settlements[i];
      if (Math.hypot(pos.x - s.x, pos.z - s.z) <= 18) {
        return { name: `${s.name} Well` };
      }
    }
    return null;
  }

  /**
   * Rolls placer gold loot based on spot richness, minigame timing score (0..3), and Trench Shovel ownership.
   */
  function resolvePanningYield(spot, perfectSwirls = 0) {
    const hasShovel = survivalState.hasItem('sluice_shovel');
    const shovelMult = hasShovel ? 1.65 : 1.0;
    const skillMult = 0.75 + perfectSwirls * 0.38; // 0.75x (0/3) -> 1.89x (3/3)
    const power = spot.richness * shovelMult * skillMult;

    if (spot.claim && spot.claim.remainingRichPans > 0) {
      spot.claim.remainingRichPans = Math.max(0, spot.claim.remainingRichPans - 1);
    }

    const found = [];
    const roll = Math.random();

    if (power >= 4.2 && roll < 0.34 + perfectSwirls * 0.1) {
      found.push({ itemId: 'motherlode_nugget', qty: 1 });
      found.push({ itemId: 'gold_dust', qty: 1 });
    } else if (power >= 2.2 && roll < 0.45 + perfectSwirls * 0.1) {
      found.push({ itemId: 'gold_nugget', qty: 1 });
      if (power >= 3.0) found.push({ itemId: 'gold_flake', qty: 1 });
    } else if (power >= 1.15 && roll < 0.65 + perfectSwirls * 0.08) {
      found.push({ itemId: 'gold_dust', qty: power >= 2.1 ? 2 : 1 });
      if (perfectSwirls >= 2) found.push({ itemId: 'gold_flake', qty: 1 });
    } else if (power >= 0.45 || perfectSwirls >= 1) {
      const flakes = Math.max(1, Math.round(power * (0.9 + Math.random() * 0.7)));
      found.push({ itemId: 'gold_flake', qty: Math.min(4, flakes) });
    }

    let estValue = 0;
    for (const f of found) {
      survivalState.addItem(f.itemId, f.qty);
      estValue += (getItemDef(f.itemId)?.sellPrice || 0) * f.qty;
    }

    survivalState.goldPannedCount += 1;
    // Panning takes modest physical effort
    survivalState.stamina = Math.max(0, survivalState.stamina - 10);

    return {
      found,
      estValue: Math.round(estValue * 100) / 100,
      hasShovel
    };
  }

  function update(dt, playerPos, simDaysDelta = 0) {
    _elapsed += dt;

    // Slowly replenish depleted claims over in-game days as river current brings fresh silt
    if (simDaysDelta > 0) {
      for (let i = 0; i < claims.length; i++) {
        const c = claims[i];
        if (c.remainingRichPans < c.maxPans) {
          c.remainingRichPans = Math.min(c.maxPans, c.remainingRichPans + simDaysDelta * 3.0);
        }
      }
    }

    if (!playerPos) return;

    // Lazy-build 3D landmarks for nearby gold claims & animate golden water sparkles
    for (let i = 0; i < claims.length; i++) {
      const c = claims[i];
      const dSq = (playerPos.x - c.x) * (playerPos.x - c.x) + (playerPos.z - c.z) * (playerPos.z - c.z);
      let vis = builtVisuals.get(c.id);
      if (dSq < 380 * 380) {
        if (!vis) {
          vis = buildClaimLandmarkMesh(c, sharedMats);
          root.add(vis.group);
          builtVisuals.set(c.id, vis);
        }
        vis.group.visible = true;
        const sparkleActive = c.remainingRichPans > 0.5;
        for (let j = 0; j < vis.glints.length; j++) {
          const gl = vis.glints[j];
          gl.mesh.visible = sparkleActive;
          if (sparkleActive) {
            const pulse = 0.5 + 0.5 * Math.sin(_elapsed * 4.2 + gl.phase);
            gl.mesh.scale.setScalar(0.5 + pulse * 0.9);
            gl.mesh.rotation.y = _elapsed * 2.2 + gl.phase;
            gl.mesh.position.y = gl.baseY + Math.sin(_elapsed * 2.6 + gl.phase) * 0.08;
          }
        }
      } else if (vis) {
        vis.group.visible = false;
      }
    }
  }

  return {
    claims,
    queryPanningSpot,
    queryFreshWaterSource,
    resolvePanningYield,
    update
  };
}
