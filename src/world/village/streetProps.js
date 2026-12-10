import * as THREE from 'three';
import { addBox, addWorldCollider } from './buildingHelpers.js';
import { addBarrel, addCrate } from './interiorProps.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

function sb(parent, w, h, d, mat, x, y, z, { cast = false, receive = true, rotX = 0, rotY = 0, rotZ = 0 } = {}) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.rotation.set(rotX, rotY, rotZ);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

// =============================================================================
// 1. CAST-IRON & TIMBER STREET / STATION BENCH
// =============================================================================
export function addWoodenBench(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Slatted timber seat & backrest
  sb(g, 1.95, 0.06, 0.22, mats.woodWarm, 0, 0.46, 0.08, { cast: true });
  sb(g, 1.95, 0.06, 0.20, mats.woodWarm, 0, 0.45, -0.14);
  sb(g, 1.95, 0.16, 0.06, mats.woodWarm, 0, 0.84, -0.26, { rotX: -0.18, cast: true });
  sb(g, 1.95, 0.14, 0.06, mats.woodWarm, 0, 0.64, -0.22, { rotX: -0.18 });
  // Cast-iron side frames & armrests
  for (const sx of [-0.82, 0.82]) {
    sb(g, 0.08, 0.46, 0.50, mats.iron, sx, 0.23, -0.02);
    sb(g, 0.07, 0.48, 0.07, mats.iron, sx, 0.68, -0.23, { rotX: -0.16 });
    sb(g, 0.07, 0.06, 0.46, mats.iron, sx, 0.62, -0.02);
  }
  addWorldCollider(colliders, g, 0, 0.45, -0.04, 2.0, 0.9, 0.62);
  return g;
}

// =============================================================================
// 2. HORSE WATERING TROUGH (with shimmering blue water)
// =============================================================================
export function addWaterTrough(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Timber trough walls & floor
  sb(g, 2.1, 0.12, 0.88, mats.woodWeathered, 0, 0.14, 0);
  sb(g, 2.1, 0.58, 0.1, mats.woodWeathered, 0, 0.44, 0.39, { cast: true });
  sb(g, 2.1, 0.58, 0.1, mats.woodWeathered, 0, 0.44, -0.39, { cast: true });
  sb(g, 0.1, 0.58, 0.88, mats.woodWeathered, -1.0, 0.44, 0);
  sb(g, 0.1, 0.58, 0.88, mats.woodWeathered, 1.0, 0.44, 0);
  // Iron corner bands & stubby legs
  for (const lx of [-0.82, 0.82]) {
    sb(g, 0.14, 0.2, 0.78, mats.woodDark, lx, 0.08, 0);
    sb(g, 0.08, 0.58, 0.92, mats.iron, lx, 0.44, 0);
  }
  // Water surface inside trough
  sb(g, 1.9, 0.06, 0.68, mats.glassWarm, 0, 0.62, 0);
  addWorldCollider(colliders, g, 0, 0.38, 0, 2.15, 0.76, 0.92);
  return g;
}

// =============================================================================
// 3. TWO-WHEELED MERCHANT / DOCK HANDCART (loaded with crates & sacks)
// =============================================================================
export function addHandcart(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Cart bed, slatted sides & pulling shafts
  sb(g, 1.15, 0.1, 1.65, mats.woodWeathered, 0, 0.56, 0, { cast: true });
  sb(g, 0.08, 0.42, 1.65, mats.woodWarm, -0.56, 0.78, 0);
  sb(g, 0.08, 0.42, 1.65, mats.woodWarm, 0.56, 0.78, 0);
  sb(g, 1.15, 0.42, 0.08, mats.woodWarm, 0, 0.78, -0.8);
  sb(g, 0.08, 0.08, 1.1, mats.woodDark, -0.44, 0.54, 1.25, { rotX: 0.12 });
  sb(g, 0.08, 0.08, 1.1, mats.woodDark, 0.44, 0.54, 1.25, { rotX: 0.12 });
  // Resting kick-legs
  sb(g, 0.08, 0.5, 0.08, mats.woodDark, -0.42, 0.25, 0.72);
  sb(g, 0.08, 0.5, 0.08, mats.woodDark, 0.42, 0.25, 0.72);

  // Spoked wheels
  const wheelGeo = new THREE.TorusGeometry(0.46, 0.055, 6, 12);
  wheelGeo.rotateY(Math.PI / 2);
  for (const wx of [-0.66, 0.66]) {
    const wh = new THREE.Mesh(wheelGeo, mats.woodDark);
    wh.position.set(wx, 0.46, -0.08);
    wh.castShadow = true;
    g.add(wh);
  }
  // Cargo load (crates + cream burlap sack)
  sb(g, 0.58, 0.56, 0.58, mats.woodWarm, -0.18, 0.9, -0.32, { rotY: 0.14, cast: true });
  sb(g, 0.46, 0.44, 0.46, mats.woodDark, 0.26, 0.84, -0.28, { rotY: -0.2 });
  sb(g, 0.68, 0.34, 0.48, mats.clothCream, 0.05, 0.78, 0.36, { rotY: 0.25 });

  addWorldCollider(colliders, g, 0, 0.65, 0.1, 1.45, 1.3, 2.3);
  return g;
}

// =============================================================================
// 4. FOUR-WHEELED FLATBED CARGO DRAY / FREIGHT WAGON
// =============================================================================
export function addFlatbedDray(parent, mats, x, y, z, rotY = 0, {
  cargo = 'barrels', // 'barrels' | 'lumber' | 'crates'
  colliders = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Heavy flatbed deck & driver bench
  sb(g, 2.0, 0.16, 4.1, mats.woodWeathered, 0, 1.05, 0, { cast: true });
  sb(g, 0.1, 0.32, 4.1, mats.woodDark, -0.96, 1.24, 0);
  sb(g, 0.1, 0.32, 4.1, mats.woodDark, 0.96, 1.24, 0);
  sb(g, 1.9, 0.42, 0.45, mats.woodDark, 0, 1.44, 1.72, { cast: true });
  sb(g, 1.9, 0.42, 0.1, mats.woodDark, 0, 1.72, 1.52);

  // 4 Heavy Iron-Rimmed Wheels
  const wheelGeo = new THREE.TorusGeometry(0.56, 0.065, 6, 12);
  wheelGeo.rotateY(Math.PI / 2);
  for (const wx of [-1.08, 1.08]) {
    for (const wz of [-1.35, 1.35]) {
      const wh = new THREE.Mesh(wheelGeo, mats.woodDark);
      wh.position.set(wx, 0.56, wz);
      wh.castShadow = true;
      g.add(wh);
    }
  }

  // Cargo Load
  if (cargo === 'lumber') {
    for (let r = 0; r < 3; r++) {
      for (let c = -2; c <= 2; c++) {
        sb(g, 0.28, 0.2, 3.3, r % 2 === 0 ? mats.woodWarm : mats.woodWeathered, c * 0.34, 1.24 + r * 0.21, -0.35, { cast: r === 2 });
      }
    }
  } else if (cargo === 'crates') {
    addCrate(g, mats, -0.45, 1.13, -0.9, { size: 0.86, rotY: 0.08 });
    addCrate(g, mats, 0.45, 1.13, -0.82, { size: 0.78, rotY: -0.12 });
    addCrate(g, mats, -0.38, 1.13, 0.25, { size: 0.82, rotY: -0.06 });
    addCrate(g, mats, 0.42, 1.13, 0.3, { size: 0.74, rotY: 0.18 });
    addCrate(g, mats, 0.0, 1.95, -0.45, { size: 0.76, rotY: 0.25 });
  } else {
    // Barrels + sacks
    addBarrel(g, mats, -0.46, 1.13, -1.1);
    addBarrel(g, mats, 0.44, 1.13, -1.05);
    addBarrel(g, mats, -0.44, 1.13, -0.2);
    addBarrel(g, mats, 0.46, 1.13, -0.18);
    sb(g, 0.85, 0.4, 0.6, mats.clothCream, -0.25, 1.33, 0.72, { rotY: 0.2 });
    sb(g, 0.75, 0.36, 0.55, mats.clothCream, 0.35, 1.31, 0.78, { rotY: -0.3 });
  }

  addWorldCollider(colliders, g, 0, 1.15, 0, 2.25, 2.3, 4.25);
  return g;
}

// =============================================================================
// 5. STREET MARKET / VENDOR STALL (Striped Canvas Awning & Wares)
// =============================================================================
export function addMarketStall(parent, mats, x, y, z, rotY = 0, {
  canopyMat = null,
  colliders = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const cMat = canopyMat || mats.clothRed;
  // Counter table + 4 corner poles
  sb(g, 3.1, 0.92, 1.15, mats.woodDark, 0, 0.46, 0, { cast: true });
  sb(g, 3.3, 0.1, 1.3, mats.woodWarm, 0, 0.96, 0);
  for (const px of [-1.48, 1.48]) {
    sb(g, 0.1, 2.55, 0.1, mats.woodDark, px, 1.28, -0.52);
    sb(g, 0.1, 2.25, 0.1, mats.woodDark, px, 1.12, 0.52);
  }
  // Sloped cloth awning canopy with cream valance strip
  sb(g, 3.45, 0.12, 1.65, cMat, 0, 2.42, 0.04, { rotX: 0.24, cast: true });
  sb(g, 3.45, 0.26, 0.06, mats.clothCream, 0, 2.12, 0.82);

  // Tabletop market goods (produce crates, jars, loaves, cloth bolts)
  sb(g, 0.65, 0.26, 0.52, mats.woodWeathered, -0.95, 1.14, 0.05, { rotY: 0.12 });
  sb(g, 0.56, 0.18, 0.44, mats.clothGreen, -0.95, 1.28, 0.05);
  sb(g, 0.65, 0.26, 0.52, mats.woodWeathered, -0.1, 1.14, -0.04, { rotY: -0.08 });
  sb(g, 0.54, 0.18, 0.42, mats.hay, -0.1, 1.28, -0.04);
  sb(g, 0.72, 0.28, 0.48, mats.clothCream, 0.85, 1.15, 0.02, { rotY: 0.16 });
  sb(g, 0.52, 0.22, 0.36, mats.clothNavy, 0.88, 1.36, -0.02, { rotY: -0.14 });

  addWorldCollider(colliders, g, 0, 1.2, 0, 3.3, 2.4, 1.35);
  return g;
}

// =============================================================================
// 6. BURLAP FLOUR / GRAIN SACK CLUSTER
// =============================================================================
export function addFlourSacks(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 0.74, 0.34, 0.48, mats.clothCream, -0.22, 0.17, 0.08, { rotY: 0.15, cast: true });
  sb(g, 0.72, 0.32, 0.46, mats.clothCream, 0.34, 0.16, -0.12, { rotY: -0.28, cast: true });
  sb(g, 0.68, 0.32, 0.46, mats.clothCream, 0.04, 0.48, -0.02, { rotY: 0.42, rotZ: 0.08, cast: true });
  // Standing leaned sack
  sb(g, 0.44, 0.74, 0.34, mats.clothCream, -0.58, 0.36, -0.18, { rotX: -0.18, rotY: 0.35 });

  addWorldCollider(colliders, g, 0, 0.38, 0, 1.45, 0.76, 0.95);
  return g;
}

// =============================================================================
// 7. CRIBBED LUMBER / TIMBER STACK
// =============================================================================
export function addTimberStack(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Ground sleepers
  sb(g, 1.65, 0.14, 0.16, mats.woodDark, 0, 0.07, -1.2);
  sb(g, 1.65, 0.14, 0.16, mats.woodDark, 0, 0.07, 1.2);

  for (let row = 0; row < 4; row++) {
    const count = row === 3 ? 3 : 4;
    for (let c = 0; c < count; c++) {
      const bx = -((count - 1) * 0.36) / 2 + c * 0.36;
      const mat = (row + c) % 2 === 0 ? mats.woodWarm : mats.woodWeathered;
      sb(g, 0.30, 0.22, 3.4, mat, bx, 0.25 + row * 0.23, 0, { cast: row === 3 });
    }
  }
  addWorldCollider(colliders, g, 0, 0.56, 0, 1.65, 1.12, 3.45);
  return g;
}

// =============================================================================
// 8. MIXED HARBOR / RAIL CARGO CLUSTER (Crates + Barrels + Sacks)
// =============================================================================
export function addCargoCluster(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addCrate(g, mats, -0.55, 0, -0.35, { size: 0.92, rotY: 0.12 });
  addCrate(g, mats, 0.42, 0, -0.28, { size: 0.78, rotY: -0.18 });
  addCrate(g, mats, -0.45, 0.92, -0.32, { size: 0.66, rotY: 0.35 });
  addBarrel(g, mats, 0.55, 0, 0.58);
  addBarrel(g, mats, -0.25, 0, 0.62);
  sb(g, 0.68, 0.32, 0.45, mats.clothCream, -0.95, 0.16, 0.42, { rotY: 0.45 });

  addWorldCollider(colliders, g, 0, 0.78, 0.1, 2.2, 1.56, 1.9);
  return g;
}

// =============================================================================
// 9. MARITIME ANCHOR, COILED ROPE & LOBSTER TRAPS (Harbor Piers & Quay)
// =============================================================================
export function addMaritimeGear(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Coiled hemp rope spool
  const coilGeo = new THREE.TorusGeometry(0.36, 0.12, 6, 12);
  coilGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(coilGeo, mats.hay);
    ring.position.set(-0.55, 0.12 + i * 0.18, 0.25);
    ring.scale.setScalar(1 - i * 0.14);
    g.add(ring);
  }
  // Wooden slatted lobster/fish trap box
  sb(g, 0.95, 0.48, 0.62, mats.woodWeathered, 0.45, 0.24, 0.2, { rotY: -0.22, cast: true });
  sb(g, 0.98, 0.08, 0.66, mats.woodDark, 0.45, 0.48, 0.2, { rotY: -0.22 });
  // Heavy iron ship anchor resting at an angle
  const anchor = new THREE.Group();
  anchor.position.set(-0.1, 0.68, -0.42);
  anchor.rotation.set(0.35, 0.2, 0.25);
  sb(anchor, 0.14, 1.45, 0.14, mats.iron, 0, 0, 0, { cast: true });
  sb(anchor, 0.95, 0.12, 0.12, mats.iron, 0, 0.52, 0);
  sb(anchor, 0.88, 0.16, 0.16, mats.iron, 0, -0.62, 0);
  sb(anchor, 0.18, 0.38, 0.16, mats.iron, -0.42, -0.46, 0, { rotZ: -0.45 });
  sb(anchor, 0.18, 0.38, 0.16, mats.iron, 0.42, -0.46, 0, { rotZ: 0.45 });
  g.add(anchor);

  addWorldCollider(colliders, g, 0, 0.55, 0, 1.8, 1.1, 1.25);
  return g;
}

// =============================================================================
// 10. VICTORIAN STEAMER TRUNKS & LUGGAGE PILE (Train Platforms & Packet Pier)
// =============================================================================
export function addLuggagePile(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Large dark-leather banded steamer trunk
  sb(g, 1.05, 0.56, 0.62, mats.woodDark, -0.15, 0.28, 0, { rotY: 0.12, cast: true });
  sb(g, 1.08, 0.06, 0.64, mats.brass, -0.15, 0.44, 0, { rotY: 0.12 });
  // Smaller navy/red valise stacked on top
  sb(g, 0.68, 0.36, 0.44, mats.clothNavy, -0.12, 0.74, -0.04, { rotY: -0.24, cast: true });
  sb(g, 0.54, 0.42, 0.32, mats.clothRed, 0.64, 0.21, 0.18, { rotY: 0.42 });

  addWorldCollider(colliders, g, 0.12, 0.48, 0.05, 1.55, 0.96, 0.95);
  return g;
}

// =============================================================================
// 11. CAST-IRON STREET WATER PUMP & BUCKET
// =============================================================================
export function addStreetWaterPump(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 0.72, 0.16, 0.72, mats.stone, 0, 0.08, 0);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.15, 8), mats.iron);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mats.iron);
  cap.position.y = 1.32;
  g.add(cap);
  // Spout & pump handle
  sb(g, 0.1, 0.1, 0.38, mats.iron, 0, 0.95, 0.22, { rotX: 0.25 });
  sb(g, 0.07, 0.68, 0.07, mats.iron, 0, 1.02, -0.24, { rotX: -0.55 });
  // Wooden bucket underneath spout
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.32, 8), mats.woodWarm);
  bucket.position.set(0, 0.32, 0.34);
  g.add(bucket);

  addWorldCollider(colliders, g, 0, 0.68, 0.06, 0.78, 1.38, 0.92);
  return g;
}

// =============================================================================
// 12. TOWN NOTICE / SHIPPING BULLETIN KIOSK
// =============================================================================
export function addNoticeBoard(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 0.16, 2.35, 0.16, mats.woodDark, -1.05, 1.18, 0, { cast: true });
  sb(g, 0.16, 2.35, 0.16, mats.woodDark, 1.05, 1.18, 0, { cast: true });
  sb(g, 2.0, 1.28, 0.14, mats.woodWarm, 0, 1.55, 0, { cast: true });
  // Sloped shingle weather-hood on top
  sb(g, 2.45, 0.14, 0.86, mats.slateRoof, 0, 2.38, 0.08, { rotX: 0.22, cast: true });
  // Paper notices pinned on both front & back
  const papers = [[-0.62, 1.72], [-0.12, 1.62], [0.42, 1.76], [-0.45, 1.24], [0.18, 1.22], [0.68, 1.32]];
  for (const [px, py] of papers) {
    sb(g, 0.32, 0.38, 0.03, mats.clothCream, px, py, 0.08, { rotZ: (px * 0.12) });
    sb(g, 0.32, 0.38, 0.03, mats.clothCream, -px, py, -0.08, { rotZ: (-px * 0.12) });
  }
  addWorldCollider(colliders, g, 0, 1.2, 0, 2.3, 2.4, 0.42);
  return g;
}

// =============================================================================
// 13. STREET DIRECTIONAL SIGNPOST
// =============================================================================
export function addStreetSignPost(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 0.14, 3.1, 0.14, mats.iron, 0, 1.55, 0, { cast: true });
  sb(g, 1.05, 0.24, 0.06, mats.clothCream, 0.42, 2.75, 0);
  sb(g, 0.98, 0.24, 0.06, mats.clothCream, 0, 2.46, 0.38, { rotY: Math.PI / 2 });
  sb(g, 0.92, 0.22, 0.06, mats.woodWarm, -0.38, 2.18, 0);

  addWorldCollider(colliders, g, 0, 1.55, 0, 0.28, 3.1, 0.28);
  return g;
}

// =============================================================================
// 14. STONE STREET PLANTER WITH STYLIZED SHRUB (Civic & Promenade)
// =============================================================================
export function addPlanterBox(parent, mats, x, y, z, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  sb(g, 1.12, 0.62, 1.12, mats.limestone, 0, 0.31, 0, { cast: true });
  sb(g, 1.22, 0.12, 1.22, mats.stone, 0, 0.64, 0);
  sb(g, 0.92, 0.1, 0.92, mats.woodDark, 0, 0.62, 0);
  // Stylized low-poly evergreen shrub
  const bush1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), mats.clothGreen);
  bush1.position.set(0, 1.02, 0);
  bush1.castShadow = true;
  g.add(bush1);
  const bush2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mats.clothGreen);
  bush2.position.set(0.22, 0.88, 0.18);
  g.add(bush2);

  addWorldCollider(colliders, g, 0, 0.6, 0, 1.24, 1.2, 1.24);
  return g;
}

// =============================================================================
// 15. 1865 PILLAR POSTBOX / MAILBOX & NEWSSTAND
// =============================================================================
export function addMailPostBox(parent, mats, x, y, z, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 1.22, 10), mats.clothGreen);
  pillar.position.y = 0.61;
  pillar.castShadow = true;
  g.add(pillar);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.24, 10), mats.iron);
  cap.position.y = 1.32;
  g.add(cap);
  sb(g, 0.24, 0.06, 0.08, mats.brass, 0, 0.98, 0.23);

  addWorldCollider(colliders, g, 0, 0.7, 0, 0.58, 1.42, 0.58);
  return g;
}

export function addNewsstandRack(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 1.25, 1.25, 0.55, mats.woodDark, 0, 0.62, 0, { cast: true });
  sb(g, 1.35, 0.1, 0.72, mats.clothNavy, 0, 1.32, 0.08, { rotX: 0.2 });
  // Paper stacks on sloped tray
  sb(g, 0.34, 0.22, 0.32, mats.clothCream, -0.34, 0.82, 0.14);
  sb(g, 0.34, 0.16, 0.32, mats.clothCream, 0.04, 0.79, 0.14);
  sb(g, 0.34, 0.25, 0.32, mats.clothCream, 0.40, 0.84, 0.14);

  addWorldCollider(colliders, g, 0, 0.65, 0, 1.32, 1.35, 0.65);
  return g;
}

// =============================================================================
// 16. WOODEN COAL BIN & WHEELBARROW (Alleys, Smithies & Foundry)
// =============================================================================
export function addCoalBin(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 1.45, 0.85, 0.9, mats.woodDark, 0, 0.42, 0, { cast: true });
  sb(g, 1.52, 0.1, 0.98, mats.woodWeathered, 0, 0.9, 0.02, { rotX: 0.18 });
  sb(g, 0.7, 0.18, 0.5, mats.coal, 0.95, 0.09, 0.1);
  addWorldCollider(colliders, g, 0, 0.48, 0, 1.55, 0.96, 1.0);
  return g;
}

export function addWheelbarrow(parent, mats, x, y, z, rotY = 0, { fill = 'coal', colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Handles & legs
  sb(g, 0.07, 0.07, 1.75, mats.woodDark, -0.26, 0.46, 0.12, { rotX: -0.06 });
  sb(g, 0.07, 0.07, 1.75, mats.woodDark, 0.26, 0.46, 0.12, { rotX: -0.06 });
  sb(g, 0.07, 0.42, 0.07, mats.woodDark, -0.24, 0.21, 0.44);
  sb(g, 0.07, 0.42, 0.07, mats.woodDark, 0.24, 0.21, 0.44);
  // Wooden tray & fill mound
  sb(g, 0.72, 0.34, 0.92, mats.woodWeathered, 0, 0.58, -0.04, { cast: true });
  const moundMat = fill === 'hay' ? mats.hay : mats.coal;
  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), moundMat);
  mound.scale.set(1.0, 0.65, 1.2);
  mound.position.set(0, 0.78, -0.06);
  g.add(mound);
  // Front iron wheel
  const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 10), mats.iron);
  wh.rotation.z = Math.PI / 2;
  wh.position.set(0, 0.26, -0.78);
  g.add(wh);

  addWorldCollider(colliders, g, 0, 0.45, 0, 0.82, 0.9, 1.8);
  return g;
}

// =============================================================================
// 17. INDUSTRIAL IRON ORE CART & PIPE STACK (Foundry District)
// =============================================================================
export function addIndustrialOreCart(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 1.35, 0.82, 1.95, mats.iron, 0, 0.78, 0, { cast: true });
  sb(g, 1.15, 0.38, 1.72, mats.coal, 0, 1.24, 0);
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.1, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const wx of [-0.66, 0.66]) {
    for (const wz of [-0.62, 0.62]) {
      const wh = new THREE.Mesh(wheelGeo, mats.railSteel);
      wh.position.set(wx, 0.28, wz);
      g.add(wh);
    }
  }
  addWorldCollider(colliders, g, 0, 0.7, 0, 1.48, 1.42, 2.05);
  return g;
}

export function addIronPipeBundle(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const pipeGeo = new THREE.CylinderGeometry(0.18, 0.18, 3.6, 8);
  pipeGeo.rotateX(Math.PI / 2);
  const offsets = [[-0.4, 0.18], [0, 0.18], [0.4, 0.18], [-0.2, 0.5], [0.2, 0.5], [0, 0.82]];
  for (const [px, py] of offsets) {
    const p = new THREE.Mesh(pipeGeo, mats.iron);
    p.position.set(px, py, 0);
    p.castShadow = py > 0.4;
    g.add(p);
  }
  addWorldCollider(colliders, g, 0, 0.52, 0, 1.25, 1.05, 3.65);
  return g;
}

// =============================================================================
// 18. HAY BALES & BACK-ALLEY CLOTHESLINE
// =============================================================================
export function addHayBaleCluster(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  sb(g, 1.15, 0.62, 0.74, mats.hay, -0.52, 0.31, 0.1, { rotY: 0.12, cast: true });
  sb(g, 1.12, 0.60, 0.72, mats.hay, 0.65, 0.30, -0.15, { rotY: -0.22, cast: true });
  sb(g, 1.08, 0.58, 0.70, mats.hay, 0.06, 0.89, -0.04, { rotY: 0.32, cast: true });
  addWorldCollider(colliders, g, 0.05, 0.62, 0, 2.35, 1.24, 1.1);
  return g;
}

export function addClothesline(parent, mats, x, y, z, rotY = 0, { span = 6.2, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const half = span / 2;
  sb(g, 0.12, 2.9, 0.12, mats.woodDark, -half, 1.45, 0, { cast: true });
  sb(g, 0.12, 2.9, 0.12, mats.woodDark, half, 1.45, 0, { cast: true });
  sb(g, span, 0.03, 0.03, mats.woodWeathered, 0, 2.68, 0);

  const clothMats = [mats.clothCream, mats.clothRed, mats.clothNavy, mats.clothCream, mats.clothGreen];
  for (let i = 0; i < 5; i++) {
    const cx = -half + 0.9 + (i / 4) * (span - 1.8);
    const ch = 0.62 + (i % 2) * 0.24;
    sb(g, 0.56, ch, 0.04, clothMats[i], cx, 2.66 - ch / 2, 0, { rotX: 0.06 * (i % 2 ? 1 : -1) });
  }
  addWorldCollider(colliders, g, -half, 1.45, 0, 0.24, 2.9, 0.24);
  addWorldCollider(colliders, g, half, 1.45, 0, 0.24, 2.9, 0.24);
  return g;
}

// =============================================================================
// 19. ROADSIDE CARVED STONE MILEPOST
// =============================================================================
export function addRoadMilepost(parent, mats, x, y, z, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  sb(g, 0.42, 1.05, 0.28, mats.limestone, 0, 0.52, 0, { cast: true });
  sb(g, 0.48, 0.14, 0.34, mats.stone, 0, 1.08, 0);
  addWorldCollider(colliders, g, 0, 0.58, 0, 0.5, 1.16, 0.36);
  return g;
}
