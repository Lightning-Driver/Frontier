import * as THREE from 'three';
import { addBox, addWorldCollider } from './buildingHelpers.js';

/**
 * Detailed, parameterized, and collidable Western furniture & prop library.
 * Every piece accepts `colliders` so it registers accurate world-space AABB collision
 * relative to its parent building group.
 */

export function addBarrel(parent, mats, x, y, z, { colliders = null, scale = 1.0 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.30, 0.88, 10), mats.woodDark);
  body.position.y = 0.44;
  body.castShadow = body.receiveShadow = true;
  g.add(body);
  for (const hy of [0.18, 0.44, 0.70]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.045, 10), mats.iron);
    hoop.position.y = hy;
    g.add(hoop);
  }
  addWorldCollider(colliders, g, 0, 0.44, 0, 0.66 * scale, 0.88 * scale, 0.66 * scale);
}

export function addCrate(parent, mats, x, y, z, { size = 0.72, rotY = 0, colliders = null, woodMat = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const m = woodMat || mats.woodWarm;
  addBox(g, size, size, size, m, 0, size / 2, 0);
  // Corner framing slats for visual detail
  const s = size + 0.03;
  addBox(g, s, 0.08, s, mats.woodDark, 0, 0.05, 0);
  addBox(g, s, 0.08, s, mats.woodDark, 0, size - 0.05, 0);
  addWorldCollider(colliders, g, 0, size / 2, 0, size, size, size);
}

export function addChair(parent, mats, x, y, z, rotY = 0, { woodMat = null, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const seatMat = woodMat || mats.woodWarm;
  // Seat + beveled trim
  addBox(g, 0.46, 0.06, 0.46, seatMat, 0, 0.46, 0);
  // Back posts & slatted backrest
  addBox(g, 0.055, 0.56, 0.055, mats.woodDark, -0.19, 0.74, -0.19);
  addBox(g, 0.055, 0.56, 0.055, mats.woodDark, 0.19, 0.74, -0.19);
  addBox(g, 0.42, 0.1, 0.05, seatMat, 0, 0.96, -0.19);
  addBox(g, 0.36, 0.07, 0.04, seatMat, 0, 0.78, -0.19);
  addBox(g, 0.36, 0.07, 0.04, seatMat, 0, 0.62, -0.19);
  // Legs & cross-stretchers
  for (const lx of [-0.18, 0.18]) {
    for (const lz of [-0.18, 0.18]) {
      addBox(g, 0.05, 0.46, 0.05, mats.woodDark, lx, 0.23, lz);
    }
  }
  addBox(g, 0.36, 0.035, 0.035, mats.woodDark, 0, 0.16, -0.18);
  addBox(g, 0.36, 0.035, 0.035, mats.woodDark, 0, 0.16, 0.18);

  addWorldCollider(colliders, g, 0, 0.5, 0, 0.48, 1.0, 0.48);
}

export function addTableAndChairs(parent, mats, x, y, z, {
  chairs = 3,
  round = true,
  width = 1.55,
  depth = 0.88,
  woodMat = null,
  hasProps = true,
  colliders = null,
  rotY = 0
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const topMat = woodMat || mats.woodWarm;
  if (round) {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.70, 0.08, 14), topMat);
    top.position.y = 0.78;
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.06, 14), mats.woodDark);
    rim.position.y = 0.72;
    g.add(rim);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.72, 8), mats.woodDark);
    ped.position.y = 0.36;
    g.add(ped);
    // 4 splayed feet
    addBox(g, 0.86, 0.07, 0.1, mats.woodDark, 0, 0.04, 0);
    addBox(g, 0.1, 0.07, 0.86, mats.woodDark, 0, 0.04, 0);
    addWorldCollider(colliders, g, 0, 0.42, 0, 1.44, 0.84, 1.44);
  } else {
    addBox(g, width, 0.08, depth, topMat, 0, 0.78, 0);
    addBox(g, width - 0.14, 0.1, depth - 0.14, mats.woodDark, 0, 0.70, 0);
    for (const lx of [-width / 2 + 0.12, width / 2 - 0.12]) {
      for (const lz of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
        addBox(g, 0.08, 0.74, 0.08, mats.woodDark, lx, 0.37, lz);
      }
    }
    addBox(g, width - 0.24, 0.05, 0.05, mats.woodDark, 0, 0.18, 0);
    addWorldCollider(colliders, g, 0, 0.42, 0, width, 0.84, depth);
  }

  // Stylized tabletop clutter (bottle, mug, cards/papers)
  if (hasProps) {
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.24, 7), mats.clothGreen);
    bottle.position.set(0.18, 0.94, -0.1);
    g.add(bottle);
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.11, 7), mats.brass);
    mug.position.set(-0.22, 0.88, 0.14);
    g.add(mug);
    addBox(g, 0.24, 0.012, 0.18, mats.clothCream, -0.05, 0.83, -0.05, { rotY: 0.32 });
  }

  for (let i = 0; i < chairs; i++) {
    const a = (i / chairs) * Math.PI * 2 + 0.35;
    const rad = round ? 0.98 : Math.max(width, depth) * 0.65;
    addChair(g, mats, Math.cos(a) * rad, 0, Math.sin(a) * rad, -a + Math.PI / 2, { woodMat, colliders });
  }
}

export function addCounter(parent, mats, x, y, z, {
  length = 4.2,
  depth = 0.84,
  rotY = 0,
  isBar = false,
  hasScale = false,
  colliders = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Main carcass + recessed front decorative panels
  addBox(g, length, 0.98, depth - 0.12, mats.woodDark, 0, 0.49, 0);
  addBox(g, length + 0.18, 0.1, depth + 0.1, mats.woodWarm, 0, 1.03, 0);
  addBox(g, length + 0.08, 0.12, depth - 0.04, mats.woodDark, 0, 0.06, 0);

  const panels = Math.max(2, Math.floor(length / 1.15));
  const panelW = (length - 0.4) / panels;
  for (let i = 0; i < panels; i++) {
    const px = -length / 2 + 0.2 + (i + 0.5) * panelW;
    addBox(g, panelW - 0.14, 0.62, 0.05, mats.woodWarm, px, 0.52, (depth - 0.1) / 2);
  }

  if (isBar) {
    // Brass footrail along customer side
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, length - 0.2, 8), mats.brass);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 0.18, depth / 2 + 0.14);
    g.add(rail);
    // Glasses & bottles on bar top
    for (let bx = -length / 2 + 0.6; bx < length / 2 - 0.5; bx += 1.25) {
      const btl = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.05, 0.26, 7), mats.clothRed);
      btl.position.set(bx, 1.2, -0.05);
      g.add(btl);
      const gls = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.09, 7), mats.glassWarm);
      gls.position.set(bx + 0.16, 1.12, 0.1);
      g.add(gls);
    }
  }

  if (hasScale) {
    // Brass weighing scale & ledger book
    addBox(g, 0.38, 0.05, 0.28, mats.clothCream, -0.8, 1.1, 0.05, { rotY: 0.14 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.06, 0.4, 7), mats.brass);
    post.position.set(0.75, 1.28, 0);
    g.add(post);
    addBox(g, 0.46, 0.03, 0.03, mats.brass, 0.75, 1.44, 0);
  }

  addWorldCollider(colliders, g, 0, 0.54, 0, length + 0.16, 1.08, depth + 0.1);
  return g;
}

export function addStockedShelf(parent, mats, x, y, z, {
  width = 2.6,
  height = 2.35,
  rotY = 0,
  style = 'store', // 'store' | 'bar' | 'books'
  colliders = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Cabinet backing, side uprights, crown molding
  addBox(g, width, height, 0.06, mats.woodDark, 0, height / 2, -0.22);
  addBox(g, 0.09, height, 0.48, mats.woodDark, -width / 2, height / 2, 0);
  addBox(g, 0.09, height, 0.48, mats.woodDark, width / 2, height / 2, 0);
  addBox(g, width + 0.16, 0.12, 0.54, mats.woodDark, 0, height + 0.04, 0.02);

  const shelfYs = [0.32, 0.92, 1.52, 2.08];
  for (const sy of shelfYs) {
    addBox(g, width, 0.06, 0.46, mats.woodWarm, 0, sy, 0);
  }

  const itemMats =
    style === 'bar'
      ? [mats.clothGreen, mats.clothRed, mats.brass, mats.glassWarm]
      : style === 'books'
        ? [mats.clothRed, mats.clothGreen, mats.woodDark, mats.clothCream]
        : [mats.clothCream, mats.clothRed, mats.clothGreen, mats.brass, mats.iron];

  for (let row = 0; row < 3; row++) {
    const sy = shelfYs[row] + 0.03;
    const step = style === 'books' ? 0.16 : 0.34;
    for (let ix = -width / 2 + 0.24; ix <= width / 2 - 0.24; ix += step) {
      const m = itemMats[Math.abs(Math.floor(ix * 11 + row * 5)) % itemMats.length];
      if (style === 'books') {
        const bh = 0.24 + ((Math.abs(Math.floor(ix * 17 + row)) % 4) * 0.035);
        addBox(g, 0.09, bh, 0.22, m, ix, sy + bh / 2, 0.02);
      } else if (style === 'bar' || (row + Math.floor(ix * 3)) % 2 === 0) {
        const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.30, 7), m);
        jar.position.set(ix, sy + 0.15, 0.02);
        g.add(jar);
      } else {
        addBox(g, 0.24, 0.22, 0.28, m, ix, sy + 0.11, 0.02);
      }
    }
  }

  addWorldCollider(colliders, g, 0, height / 2, 0, width + 0.1, height, 0.52);
}

export function addBed(parent, mats, x, y, z, { rotY = 0, blanketMat = null, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const blanket = blanketMat || mats.clothRed;
  // Carved 4-post frame
  addBox(g, 1.24, 0.24, 2.12, mats.woodDark, 0, 0.30, 0);
  for (const px of [-0.58, 0.58]) {
    addBox(g, 0.1, 1.25, 0.1, mats.woodDark, px, 0.62, -1.02); // headboard posts
    addBox(g, 0.1, 0.82, 0.1, mats.woodDark, px, 0.41, 1.02);  // footboard posts
  }
  addBox(g, 1.18, 0.72, 0.08, mats.woodWarm, 0, 0.78, -1.02);
  addBox(g, 1.18, 0.36, 0.08, mats.woodWarm, 0, 0.56, 1.02);
  // Mattress, blanket & two pillows
  addBox(g, 1.12, 0.24, 1.94, mats.clothCream, 0, 0.54, 0);
  addBox(g, 1.16, 0.26, 1.32, blanket, 0, 0.56, 0.32);
  addBox(g, 0.44, 0.14, 0.34, mats.clothCream, -0.26, 0.71, -0.70, { rotY: 0.08 });
  addBox(g, 0.44, 0.14, 0.34, mats.clothCream, 0.26, 0.71, -0.70, { rotY: -0.06 });

  addWorldCollider(colliders, g, 0, 0.55, 0, 1.28, 1.1, 2.16);
}

export function addDresser(parent, mats, x, y, z, { rotY = 0, width = 1.1, hasWashbasin = false, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addBox(g, width, 0.96, 0.52, mats.woodDark, 0, 0.48, 0);
  addBox(g, width + 0.08, 0.07, 0.58, mats.woodWarm, 0, 0.99, 0);
  // 3 drawers with brass knobs
  for (let i = 0; i < 3; i++) {
    const dy = 0.2 + i * 0.28;
    addBox(g, width - 0.14, 0.22, 0.04, mats.woodWarm, 0, dy, 0.26);
    addBox(g, 0.06, 0.06, 0.06, mats.brass, -width * 0.22, dy, 0.29);
    addBox(g, 0.06, 0.06, 0.06, mats.brass, width * 0.22, dy, 0.29);
  }
  if (hasWashbasin) {
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.1, 10), mats.clothCream);
    basin.position.set(-0.14, 1.07, 0);
    g.add(basin);
    const pitcher = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.24, 8), mats.clothCream);
    pitcher.position.set(0.22, 1.14, -0.04);
    g.add(pitcher);
  }

  addWorldCollider(colliders, g, 0, 0.52, 0, width + 0.08, 1.05, 0.58);
}

export function addNightstand(parent, mats, x, y, z, { rotY = 0, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addBox(g, 0.54, 0.62, 0.48, mats.woodDark, 0, 0.31, 0);
  addBox(g, 0.60, 0.06, 0.54, mats.woodWarm, 0, 0.65, 0);
  addBox(g, 0.42, 0.20, 0.04, mats.woodWarm, 0, 0.46, 0.24);
  addBox(g, 0.05, 0.05, 0.05, mats.brass, 0, 0.46, 0.27);
  // Candle holder on top
  const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 6), mats.clothCream);
  candle.position.set(0.08, 0.75, 0);
  g.add(candle);

  addWorldCollider(colliders, g, 0, 0.35, 0, 0.6, 0.72, 0.54);
}

export function addPotbellyStove(parent, mats, lighting, x, y, z, { colliders = null, pipeHeight = 2.6 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.46, 0.20, 10), mats.iron);
  base.position.y = 0.10;
  g.add(base);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), mats.iron);
  belly.scale.set(1, 1.25, 1);
  belly.position.y = 0.65;
  belly.castShadow = true;
  g.add(belly);
  const topRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.14, 10), mats.iron);
  topRing.position.y = 1.12;
  g.add(topRing);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, pipeHeight, 8), mats.iron);
  pipe.position.y = 1.15 + pipeHeight / 2;
  g.add(pipe);

  const emberMat = mats.stoveEmber || new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: new THREE.Color(0xff4e14),
    emissiveIntensity: 2.2,
    roughness: 0.4
  });
  addBox(g, 0.22, 0.18, 0.08, emberMat, 0, 0.62, 0.35);

  if (lighting && lighting.registerVirtualLight) {
    const anchor = new THREE.Object3D();
    anchor.position.set(0, 0.65, 0.55);
    g.add(anchor);
    lighting.registerVirtualLight(anchor, {
      color: 0xff6b28,
      baseIntensity: 3.8,
      distance: 5.0,
      flickerSpeed: 8.5,
      flickerAmp: 0.2,
      alwaysOn: true
    });
  } else if (lighting) {
    const light = new THREE.PointLight(0xff6b28, 3.8, 4.6, 2.2);
    light.position.set(0, 0.65, 0.55);
    g.add(light);
    lighting.registerLocalLight(light, { baseIntensity: 3.8, flickerSpeed: 8.5, flickerAmp: 0.2, alwaysOn: true });
  }

  addWorldCollider(colliders, g, 0, 0.7, 0, 0.92, 1.4, 0.92);
}

export function addPiano(parent, mats, x, y, z, { rotY = 0, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addBox(g, 1.66, 1.38, 0.54, mats.woodDark, 0, 0.69, 0);
  addBox(g, 1.72, 0.08, 0.60, mats.woodWarm, 0, 1.40, 0.02);
  addBox(g, 1.58, 0.14, 0.36, mats.woodWarm, 0, 0.74, 0.34);
  addBox(g, 1.46, 0.04, 0.22, mats.clothCream, 0, 0.82, 0.36);
  // Black sharps strip + sheet music + brass pedals
  addBox(g, 1.32, 0.03, 0.08, mats.iron, 0, 0.84, 0.29);
  addBox(g, 0.48, 0.32, 0.03, mats.clothCream, 0, 1.04, 0.29, { rotX: -0.22 });
  addBox(g, 0.06, 0.04, 0.12, mats.brass, -0.1, 0.06, 0.32);
  addBox(g, 0.06, 0.04, 0.12, mats.brass, 0.1, 0.06, 0.32);
  // Cushioned bench
  addBox(g, 0.72, 0.08, 0.36, mats.clothRed, 0, 0.50, 0.82);
  addBox(g, 0.64, 0.46, 0.28, mats.woodDark, 0, 0.23, 0.82);

  addWorldCollider(colliders, g, 0, 0.72, 0.22, 1.72, 1.44, 1.15);
}

export function addJailCell(parent, mats, x, y, z, {
  width = 2.6,
  depth = 2.7,
  height = 3.4,
  leftBars = false,
  rightBars = false,
  colliders = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  const frontZ = depth / 2;
  const doorW = 1.02;
  const doorH = 2.25;
  const doorX = width / 2 - doorW / 2 - 0.18;

  // Heavy top & middle horizontal iron rails across front
  addBox(g, width, 0.12, 0.12, mats.iron, 0, height - 0.08, frontZ);
  addBox(g, width, 0.09, 0.10, mats.iron, 0, doorH + 0.04, frontZ);

  // Stationary bars to the left of the jail door
  const fixedStart = -width / 2;
  const fixedEnd = doorX - doorW / 2;
  const fixedSpan = fixedEnd - fixedStart;
  const fixedCount = Math.max(2, Math.floor(fixedSpan / 0.20));
  for (let i = 0; i <= fixedCount; i++) {
    const bx = fixedStart + (i / fixedCount) * fixedSpan;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, height, 6), mats.iron);
    bar.position.set(bx, height / 2, frontZ);
    g.add(bar);
  }
  // Transom bars above the jail door
  const transomH = Math.max(0.2, height - doorH - 0.1);
  for (let i = 0; i <= 5; i++) {
    const bx = doorX - doorW / 2 + (i / 5) * doorW;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, transomH, 6), mats.iron);
    bar.position.set(bx, doorH + transomH / 2 + 0.05, frontZ);
    g.add(bar);
  }
  // Right-side lock-jamb post closing the gap between door latch edge and right wall/divider
  const rightJambBar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, height, 6), mats.iron);
  rightJambBar.position.set(width / 2 - 0.03, height / 2, frontZ);
  g.add(rightJambBar);
  if (width / 2 - (doorX + doorW / 2) > 0.12) {
    const midRightBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, height, 6), mats.iron);
    midRightBar.position.set(doorX + doorW / 2 + 0.07, height / 2, frontZ);
    g.add(midRightBar);
  }

  // Distinct Hinged Iron-Bar Jail Door (ready for future open/close interaction)
  const doorGroup = new THREE.Group();
  doorGroup.position.set(doorX - doorW / 2, 0, frontZ); // pivot on left hinge
  doorGroup.userData = { interactable: 'jail_door', isOpen: false };
  g.add(doorGroup);

  // Outer rectangular steel door frame
  addBox(doorGroup, 0.07, doorH, 0.09, mats.iron, 0.035, doorH / 2, 0);
  addBox(doorGroup, 0.07, doorH, 0.09, mats.iron, doorW - 0.035, doorH / 2, 0);
  addBox(doorGroup, doorW, 0.07, 0.09, mats.iron, doorW / 2, doorH - 0.035, 0);
  addBox(doorGroup, doorW, 0.07, 0.09, mats.iron, doorW / 2, 0.06, 0);
  addBox(doorGroup, doorW, 0.06, 0.07, mats.iron, doorW / 2, 1.12, 0);
  for (let i = 1; i <= 4; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, doorH - 0.1, 6), mats.iron);
    bar.position.set((i / 5) * doorW, doorH / 2, 0);
    doorGroup.add(bar);
  }
  // Iron hinges + lock box with brass keyhole plate
  addBox(doorGroup, 0.09, 0.14, 0.12, mats.iron, 0.02, 0.45, 0.02);
  addBox(doorGroup, 0.09, 0.14, 0.12, mats.iron, 0.02, 1.85, 0.02);
  addBox(doorGroup, 0.18, 0.24, 0.11, mats.iron, doorW - 0.12, 1.12, 0.02);
  addBox(doorGroup, 0.06, 0.09, 0.03, mats.brass, doorW - 0.12, 1.12, 0.08);

  // Optional side iron-bar dividers between adjacent cells
  for (const [enabled, sx] of [[leftBars, -width / 2], [rightBars, width / 2]]) {
    if (!enabled) continue;
    addBox(g, 0.10, 0.10, depth, mats.iron, sx, height - 0.08, 0);
    addBox(g, 0.10, 0.08, depth, mats.iron, sx, 1.45, 0);
    const sc = Math.floor(depth / 0.22);
    for (let i = 0; i <= sc; i++) {
      const bz = -depth / 2 + (i / sc) * depth;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, height, 6), mats.iron);
      bar.position.set(sx, height / 2, bz);
      g.add(bar);
    }
    addWorldCollider(colliders, g, sx, height / 2, 0, 0.16, height, depth);
  }

  // Wooden bunk & tin bucket inside cell
  addBox(g, 0.88, 0.12, 1.85, mats.woodWeathered, -width / 2 + 0.56, 0.48, -0.18);
  addBox(g, 0.80, 0.10, 1.75, mats.clothCream, -width / 2 + 0.56, 0.56, -0.18);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.28, 8), mats.iron);
  bucket.position.set(width / 2 - 0.42, 0.14, -depth / 2 + 0.42);
  g.add(bucket);

  addWorldCollider(colliders, g, 0, height / 2, frontZ, width, height, 0.18);
  return doorGroup;
}

export function addCoveredWagon(parent, mats, x, y, z, rotY = 0, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addBox(g, 2.1, 0.75, 4.2, mats.woodWeathered, 0, 1.25, 0);
  const canopyGeo = new THREE.CylinderGeometry(1.18, 1.18, 4.05, 12, 1, true, 0, Math.PI);
  canopyGeo.rotateZ(Math.PI / 2);
  canopyGeo.rotateY(Math.PI / 2);
  const canopyMat = mats.clothCream.clone();
  canopyMat.side = THREE.DoubleSide;
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 1.62, 0);
  canopy.castShadow = canopy.receiveShadow = true;
  g.add(canopy);

  const wheelGeo = new THREE.TorusGeometry(0.62, 0.07, 6, 12);
  wheelGeo.rotateY(Math.PI / 2);
  for (const wx of [-1.14, 1.14]) {
    for (const wz of [-1.35, 1.35]) {
      const wheel = new THREE.Mesh(wheelGeo, mats.woodDark);
      wheel.position.set(wx, 0.62, wz);
      wheel.castShadow = true;
      g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 8), mats.iron);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.62, wz);
      g.add(hub);
    }
  }
  addWorldCollider(colliders, g, 0, 1.4, 0, 2.35, 2.8, 4.3);
}

export function addHitchingPost(parent, mats, x, y, z, rotY = 0, { colliders = null, interactables = null, title = 'Hitching Post' } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  addBox(g, 0.12, 1.15, 0.12, mats.woodDark, -1.2, 0.55, 0);
  addBox(g, 0.12, 1.15, 0.12, mats.woodDark, 1.2, 0.55, 0);
  addBox(g, 2.7, 0.1, 0.1, mats.woodWeathered, 0, 1.02, 0);
  addWorldCollider(colliders, g, 0, 0.55, 0, 2.7, 1.1, 0.22);

  if (Array.isArray(interactables)) {
    interactables.push({
      type: 'hitching_post',
      title,
      x,
      y,
      z,
      railY: y + 1.02,
      rotY,
      radius: 4.2
    });
  }
}

export function addCampfire(parent, mats, lighting, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mats.stone);
    rock.position.set(Math.cos(a) * 0.72, 0.12, Math.sin(a) * 0.72);
    rock.scale.set(1.1, 0.65, 1.0);
    g.add(rock);
  }
  addBox(g, 0.14, 0.14, 1.1, mats.woodDark, 0, 0.14, 0, { rotY: 0.4 });
  addBox(g, 0.14, 0.14, 1.1, mats.woodDark, 0, 0.18, 0, { rotY: -0.6 });

  const flameMat = mats.campfireFlame || new THREE.MeshStandardMaterial({
    color: 0xffa834,
    emissive: new THREE.Color(0xff5a14),
    emissiveIntensity: 2.6,
    roughness: 0.4
  });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.82, 6), flameMat);
  flame.position.y = 0.46;
  flame.userData.skipMerge = true;
  g.add(flame);

  if (lighting && lighting.registerVirtualLight) {
    const anchor = new THREE.Object3D();
    anchor.position.y = 0.85;
    g.add(anchor);
    lighting.registerVirtualLight(anchor, {
      color: 0xff7d29,
      baseIntensity: 14,
      distance: 22,
      flickerSpeed: 9.5,
      flickerAmp: 0.24,
      alwaysOn: true
    });
  } else if (lighting) {
    const light = new THREE.PointLight(0xff7d29, 14, 22, 1.7);
    light.position.y = 0.85;
    g.add(light);
    lighting.registerLocalLight(light, { baseIntensity: 14, flickerSpeed: 9.5, flickerAmp: 0.24, alwaysOn: true });
  }

  return flame;
}

/**
 * 1865 Tailor's Wardrobe Rack, Hat Tree & Standing Brass Fitting Mirror.
 * Placed beside the red fitting rug inside Outfitters, Mercantiles & General Stores.
 */
export function addOutfitterWardrobe(parent, mats, x, y, z, { rotY = 0, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const wood = mats.woodDark;
  const warmWood = mats.woodWarm;
  const brass = mats.brass || mats.iron;

  // 1. Carved Oak Coat Rack Frame + Hanging 1865 Garments
  addBox(g, 1.56, 0.08, 0.44, wood, 0, 0.04, 0);
  addBox(g, 0.08, 1.72, 0.08, wood, -0.72, 0.90, 0);
  addBox(g, 0.08, 1.72, 0.08, wood, 0.72, 0.90, 0);
  // Brass hanging crossbar
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.54, 10), brass);
  rod.rotation.z = Math.PI * 0.5;
  rod.position.set(0, 1.66, 0);
  g.add(rod);

  // 4 hanging coats / ponchos on wooden hangers
  const coatMats = [mats.clothRed || mats.rugRed, mats.clothGreen || mats.woodWarm, mats.clothBlue || mats.woodWeathered, mats.leather || mats.woodDark];
  const coatXs = [-0.46, -0.15, 0.16, 0.46];
  for (let i = 0; i < 4; i++) {
    const cx = coatXs[i];
    const h = i === 0 ? 1.12 : i === 2 ? 0.95 : 0.86;
    const cm = coatMats[i % coatMats.length];
    // Hanger shoulder bar
    addBox(g, 0.24, 0.03, 0.06, warmWood, cx, 1.54, 0);
    // Hanging garment silhouette
    addBox(g, 0.22, h, 0.14, cm, cx, 1.50 - h * 0.5, 0);
    // Subtle shoulder sleeves
    addBox(g, 0.28, h * 0.55, 0.09, cm, cx, 1.50 - h * 0.28, 0);
  }

  // 2. Side Brass Hat Tree displaying Stetson & Bowler hats
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.048, 1.76, 8), wood);
  post.position.set(1.06, 0.88, 0.04);
  g.add(post);
  addBox(g, 0.42, 0.06, 0.42, wood, 1.06, 0.03, 0.04);

  // Displayed Cowboy Stetson on top peg
  const brim1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 16), mats.woodDark);
  brim1.position.set(1.06, 1.78, 0.04);
  brim1.rotation.z = -0.12;
  g.add(brim1);
  const crown1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.12, 14), mats.woodDark);
  crown1.position.set(1.06, 1.84, 0.04);
  crown1.rotation.z = -0.12;
  g.add(crown1);

  // Displayed Eastern Bowler on lower peg
  const brim2 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14), mats.iron);
  brim2.position.set(0.86, 1.48, 0.18);
  brim2.rotation.set(0.35, 0, 0.25);
  g.add(brim2);
  const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.iron);
  crown2.position.set(0.86, 1.48, 0.18);
  crown2.rotation.set(0.35, 0, 0.25);
  g.add(crown2);

  // 3. Standing Framed Fitting Mirror on opposite flank
  addBox(g, 0.64, 1.62, 0.07, wood, -1.12, 0.88, 0.08, { rotY: 0.24 });
  addBox(g, 0.52, 1.46, 0.04, mats.windowGlass || mats.limestone, -1.11, 0.88, 0.11, { rotY: 0.24 });
  addBox(g, 0.68, 0.08, 0.36, wood, -1.12, 0.04, 0.08, { rotY: 0.24 });

  // Top decorative brass sign plaque
  addBox(g, 1.15, 0.18, 0.06, brass, 0, 1.82, 0);

  addWorldCollider(colliders, g, 0, 0.92, 0, 2.55, 1.84, 0.58);
}

/**
 * Registers a world-space Outfitter Wardrobe Shop trigger from building-local coordinates
 * so rotated buildings (like Cape Halcyon) resolve exact world positions & fitting facing angles!
 */
export function registerOutfitterShopInteractable(interactables, buildingGroup, {
  id,
  title,
  settlementName,
  localX,
  localY,
  localZ,
  standLocalX,
  standLocalY,
  standLocalZ,
  localFaceYaw = 0,
  radius = 4.0
}) {
  if (!interactables) return;
  buildingGroup.updateMatrixWorld(true);
  const triggerWorld = new THREE.Vector3(localX, localY, localZ).applyMatrix4(buildingGroup.matrixWorld);
  const standWorld = new THREE.Vector3(standLocalX, standLocalY, standLocalZ).applyMatrix4(buildingGroup.matrixWorld);
  const worldFaceYaw = (buildingGroup.rotation.y || 0) + localFaceYaw;

  interactables.push({
    id,
    type: 'outfitter_shop',
    title,
    settlementName,
    x: triggerWorld.x,
    y: triggerWorld.y,
    z: triggerWorld.z,
    standX: standWorld.x,
    standY: standWorld.y,
    standZ: standWorld.z,
    faceYaw: worldFaceYaw,
    radius
  });
}

/**
 * Registers a world-space General Provisions, Gunsmith & Gold Assayer counter trigger
 * right beside the store's brass weighing scale.
 */
export function registerProvisionsShopInteractable(interactables, buildingGroup, {
  id,
  title,
  settlementName,
  localX,
  localY,
  localZ,
  radius = 3.2
}) {
  if (!interactables) return;
  buildingGroup.updateMatrixWorld(true);
  const triggerWorld = new THREE.Vector3(localX, localY, localZ).applyMatrix4(buildingGroup.matrixWorld);

  interactables.push({
    id,
    type: 'provisions_shop',
    title,
    settlementName,
    x: triggerWorld.x,
    y: triggerWorld.y,
    z: triggerWorld.z,
    radius
  });
}

/**
 * Classic 1865 Red-White-Navy Striped Barber Pole mounted beside a Barber Shop entrance.
 */
export function addBarberPole(parent, mats, x, y, z, { colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  const wood = mats.woodDark;
  const brass = mats.brass || mats.iron;
  const red = mats.clothRed || mats.rugRed;
  const white = mats.woodWhite || mats.clothCream;
  const blue = mats.clothNavy || mats.rugBlue;

  // Base pedestal & brass finial cap
  addBox(g, 0.34, 0.28, 0.34, wood, 0, 0.14, 0);
  const segH = 0.26;
  const stripeMats = [red, white, blue, white, red, white];
  for (let i = 0; i < stripeMats.length; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, segH, 10), stripeMats[i]);
    seg.position.y = 0.28 + segH * (i + 0.5);
    seg.castShadow = true;
    g.add(seg);
  }
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.08, 10), brass);
  topCap.position.y = 1.88;
  g.add(topCap);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), brass);
  finial.position.y = 2.00;
  g.add(finial);

  addWorldCollider(colliders, g, 0, 1.0, 0, 0.42, 2.0, 0.42);
}

/**
 * 1865 Oak & Leather Barber Chair, Brass Footrest, Wall Mirror & Shaving Basin Counter.
 */
export function addBarberStation(parent, mats, x, y, z, { rotY = 0, colliders = null } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const wood = mats.woodDark;
  const leather = mats.clothRed || mats.rugRed;
  const brass = mats.brass || mats.iron;
  const glass = mats.windowGlass || mats.limestone;

  // 1. Swivel Oak & Crimson Leather Barber Chair (facing +Z toward mirror)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 10), mats.iron);
  base.position.set(0, 0.06, 0.2);
  g.add(base);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.38, 8), brass);
  stem.position.set(0, 0.28, 0.2);
  g.add(stem);
  // Cushioned seat, high padded backrest & armrests
  addBox(g, 0.62, 0.14, 0.56, leather, 0, 0.52, 0.2);
  addBox(g, 0.60, 0.72, 0.14, leather, 0, 0.90, -0.06, { rotX: -0.14 });
  addBox(g, 0.24, 0.18, 0.10, leather, 0, 1.32, -0.12, { rotX: -0.1 }); // Headrest
  addBox(g, 0.09, 0.08, 0.54, wood, -0.32, 0.72, 0.22);
  addBox(g, 0.09, 0.08, 0.54, wood, 0.32, 0.72, 0.22);
  // Brass footrest
  addBox(g, 0.42, 0.04, 0.18, brass, 0, 0.18, 0.62);

  // 2. Back Shaving Counter, Porcelain Basin & Wall Mirror (behind at z = -1.15)
  addBox(g, 2.2, 0.88, 0.58, wood, 0, 0.44, -1.15);
  addBox(g, 2.28, 0.06, 0.64, mats.limestone || mats.woodWarm, 0, 0.90, -1.15);
  // Porcelain hot-water washbasin + tonic bottles
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.14, 10), mats.woodWhite || mats.clothCream);
  basin.position.set(0, 0.99, -1.12);
  g.add(basin);
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const btl = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.18, 6), i % 2 === 0 ? mats.clothGreen : mats.clothBlue);
    btl.position.set(i * 0.34, 1.02, -1.24);
    g.add(btl);
  }
  // Tall Oak-Framed Barber Mirror
  addBox(g, 1.65, 1.24, 0.08, wood, 0, 1.72, -1.40);
  addBox(g, 1.48, 1.08, 0.04, glass, 0, 1.72, -1.36);

  addWorldCollider(colliders, g, 0, 0.65, 0.15, 0.76, 1.35, 0.85);
  addWorldCollider(colliders, g, 0, 0.55, -1.15, 2.25, 1.1, 0.65);
}

/**
 * Registers a world-space Barber & Shaving Parlor trigger from building-local coordinates.
 */
export function registerBarberShopInteractable(interactables, buildingGroup, {
  id,
  title,
  settlementId = '',
  settlementName,
  localX,
  localY,
  localZ,
  standLocalX,
  standLocalY,
  standLocalZ,
  localFaceYaw = 0,
  radius = 3.2
}) {
  if (!interactables) return;
  buildingGroup.updateMatrixWorld(true);
  const triggerWorld = new THREE.Vector3(localX, localY, localZ).applyMatrix4(buildingGroup.matrixWorld);
  const standWorld = new THREE.Vector3(standLocalX, standLocalY, standLocalZ).applyMatrix4(buildingGroup.matrixWorld);
  const worldFaceYaw = (buildingGroup.rotation.y || 0) + localFaceYaw;

  interactables.push({
    id,
    type: 'barber_shop',
    title,
    settlementId,
    settlementName,
    x: triggerWorld.x,
    y: triggerWorld.y,
    z: triggerWorld.z,
    standX: standWorld.x,
    standY: standWorld.y,
    standZ: standWorld.z,
    faceYaw: worldFaceYaw,
    radius
  });
}

/**
 * Registers an interactive Wanted & Frontier Notice Board at world coordinates.
 */
export function registerWantedBoardInteractable(interactables, x, y, z, {
  id,
  title,
  settlementId = '',
  settlementName = 'Frontier Town',
  radius = 3.0
}) {
  if (!interactables) return;
  interactables.push({
    id,
    type: 'wanted_board',
    title,
    settlementId,
    settlementName,
    x,
    y,
    z,
    radius
  });
}
