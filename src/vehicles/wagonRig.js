import * as THREE from 'three';
import { getWagonSpec } from './wagonSchema.js';
import { mergeStaticGroupByMaterial } from '../world/village/meshOptimizer.js';
import { getItemSize } from '../survival/itemCatalog.js';

// ============================================================================
// Reusable Zero-GC 3D Catenary Rope / Leather Strap Mesh
// Used for Horse Lead Ropes, Wagon Harness Traces, and Driving Reins!
// ============================================================================

export class DynamicRopeMesh {
  constructor({ radius = 0.014, segments = 10, radialSegments = 5, color = 0x5c3a21, sag = 0.22 } = {}) {
    this.radius = radius;
    this.segments = segments;
    this.radialSegments = radialSegments;
    this.sag = sag;

    const ringCount = segments + 1;
    const vertsPerRing = radialSegments + 1;
    const vertCount = ringCount * vertsPerRing;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const indices = [];

    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * vertsPerRing + j;
        const b = a + 1;
        const c = (i + 1) * vertsPerRing + j;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.86,
      metalness: 0.04
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;

    this._p = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._worldUp = new THREE.Vector3(0, 1, 0);
  }

  setEndpoints(start, end, customSag = this.sag) {
    const posAttr = this.mesh.geometry.attributes.position;
    const normAttr = this.mesh.geometry.attributes.normal;
    const posArr = posAttr.array;
    const normArr = normAttr.array;

    this._dir.subVectors(end, start);
    const dist = this._dir.length();
    if (dist < 0.001) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this._dir.divideScalar(dist);

    if (Math.abs(this._dir.y) > 0.96) {
      this._right.set(1, 0, 0).cross(this._dir).normalize();
    } else {
      this._right.crossVectors(this._worldUp, this._dir).normalize();
    }
    this._up.crossVectors(this._dir, this._right).normalize();

    const segs = this.segments;
    const radSegs = this.radialSegments;
    const vertsPerRing = radSegs + 1;
    const r = this.radius;
    const effectiveSag = Math.min(customSag, dist * 0.35);

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const drop = 4 * t * (1 - t) * effectiveSag;
      const cx = start.x + (end.x - start.x) * t;
      const cy = start.y + (end.y - start.y) * t - drop;
      const cz = start.z + (end.z - start.z) * t;

      for (let j = 0; j <= radSegs; j++) {
        const theta = (j / radSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const nx = this._right.x * cosT + this._up.x * sinT;
        const ny = this._right.y * cosT + this._up.y * sinT;
        const nz = this._right.z * cosT + this._up.z * sinT;

        const idx = (i * vertsPerRing + j) * 3;
        posArr[idx] = cx + nx * r;
        posArr[idx + 1] = cy + ny * r;
        posArr[idx + 2] = cz + nz * r;
        normArr[idx] = nx;
        normArr[idx + 1] = ny;
        normArr[idx + 2] = nz;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// ============================================================================
// Procedural 1865 Spoked Wheel Builder (Iron Tire + Felloe + 12 Spokes + Hub)
// ============================================================================

function buildSpokedWheel(radius, { woodMat, ironMat, spokes = 12, tireThickness = 0.048 } = {}) {
  const wheel = new THREE.Group();

  // Outer iron tire band
  const ironTire = new THREE.Mesh(
    new THREE.TorusGeometry(radius - tireThickness * 0.35, tireThickness * 0.45, 7, 24),
    ironMat
  );
  ironTire.rotation.y = Math.PI * 0.5;
  ironTire.castShadow = true;
  wheel.add(ironTire);

  // Inner wooden felloe rim
  const woodRim = new THREE.Mesh(
    new THREE.TorusGeometry(radius - tireThickness * 1.15, tireThickness * 0.58, 7, 24),
    woodMat
  );
  woodRim.rotation.y = Math.PI * 0.5;
  woodRim.castShadow = true;
  wheel.add(woodRim);

  // Central wooden hub + iron hubcap band
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.095, 0.20, 10),
    woodMat
  );
  hub.rotation.z = Math.PI * 0.5;
  hub.castShadow = true;
  wheel.add(hub);

  const hubBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.092, 0.092, 0.045, 10),
    ironMat
  );
  hubBand.rotation.z = Math.PI * 0.5;
  hubBand.position.x = 0.055;
  wheel.add(hubBand);

  // Tapered wooden spokes
  const spokeLen = radius - tireThickness * 1.35;
  const spokeGeo = new THREE.CylinderGeometry(0.017, 0.022, spokeLen, 6);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const sp = new THREE.Mesh(spokeGeo, woodMat);
    sp.position.set(0, Math.cos(a) * spokeLen * 0.5, Math.sin(a) * spokeLen * 0.5);
    sp.rotation.x = a;
    sp.castShadow = true;
    wheel.add(sp);
  }

  mergeStaticGroupByMaterial(wheel);
  wheel.userData.skipMerge = true;
  return wheel;
}

// ============================================================================
// Detailed Interactive Wagon Rig (4 Distinct Types + Articulated Steering & Hitching)
// ============================================================================

export class WagonRig {
  constructor(typeId, { id = null, x = 0, y = 0, z = 0, yaw = 0 } = {}) {
    this.spec = getWagonSpec(typeId);
    this.id = id || `${this.spec.id}_${Math.floor(Math.random() * 1e6)}`;

    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.group.rotation.order = 'YXZ';
    this.group.rotation.y = yaw;

    // Live simulation state
    this.position = new THREE.Vector3(x, y, z);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.steerAngle = 0;
    this.wheelSpinFront = 0;
    this.wheelSpinRear = 0;

    // Hitched horse slots: array of length spec.maxHorses (null or horseRef)
    this.hitchedHorses = new Array(this.spec.maxHorses).fill(null);

    // Dynamic world-space harness traces & driving reins (added to parent scene by manager)
    this.harnessGroup = new THREE.Group();
    this._traceRopes = [];
    this._reinRopes = [];
    for (let i = 0; i < this.spec.maxHorses; i++) {
      const leftTrace = new DynamicRopeMesh({ radius: 0.013, segments: 6, color: 0x3b2416, sag: 0.08 });
      const rightTrace = new DynamicRopeMesh({ radius: 0.013, segments: 6, color: 0x3b2416, sag: 0.08 });
      leftTrace.mesh.visible = false;
      rightTrace.mesh.visible = false;
      this.harnessGroup.add(leftTrace.mesh, rightTrace.mesh);
      this._traceRopes.push({ left: leftTrace, right: rightTrace });

      const leftRein = new DynamicRopeMesh({ radius: 0.009, segments: 8, color: 0x2a180f, sag: 0.16 });
      const rightRein = new DynamicRopeMesh({ radius: 0.009, segments: 8, color: 0x2a180f, sag: 0.16 });
      leftRein.mesh.visible = false;
      rightRein.mesh.visible = false;
      this.harnessGroup.add(leftRein.mesh, rightRein.mesh);
      this._reinRopes.push({ left: leftRein, right: rightRein });
    }

    // Shared materials per wagon
    const p = this.spec.palette;
    this.mats = {
      wood: new THREE.MeshStandardMaterial({ color: p.wood, roughness: 0.84, metalness: 0.04 }),
      woodTrim: new THREE.MeshStandardMaterial({ color: p.woodTrim, roughness: 0.80, metalness: 0.06 }),
      accent: new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide }),
      iron: new THREE.MeshStandardMaterial({ color: p.iron, roughness: 0.48, metalness: 0.72 }),
      brass: new THREE.MeshStandardMaterial({ color: p.brass, roughness: 0.30, metalness: 0.82 }),
      seat: new THREE.MeshStandardMaterial({ color: p.seat, roughness: 0.72, metalness: 0.06 }),
      lanternGlow: new THREE.MeshStandardMaterial({ color: 0xffdf9a, emissive: 0xffa63d, emissiveIntensity: 0.85, roughness: 0.25 }),
      crate: new THREE.MeshStandardMaterial({ color: 0x997047, roughness: 0.90, metalness: 0.02 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x89a2ae, roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.42 })
    };

    // Articulated sub-groups
    this.bodyTiltGroup = new THREE.Group();
    this.group.add(this.bodyTiltGroup);

    this.frontAxlePivot = new THREE.Group();
    this.rearAxleGroup = new THREE.Group();
    this.wheels = { fl: null, fr: null, rl: null, rr: null };

    // Anchor nodes for driver, passenger, lanterns, and hitch slots
    this.driverAnchor = new THREE.Group();
    this.passengerAnchor = new THREE.Group();
    this.driverReinAnchorL = new THREE.Group();
    this.driverReinAnchorR = new THREE.Group();
    this.lanternAnchors = [];
    this.slotAnchors = [];

    // Ownership & Per-Wagon Pack/Cargo Storage
    this.isOwned = false;
    this.ownerId = null; // 'player' | 'stable' | 'npc' | null
    this.isRented = false;
    this.rentedFromId = null;
    this.cargoPacks = 0;
    this.cargoInventory = new Map();

    // Scratch vectors
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
    this._tmpE = new THREE.Vector3();
    this._tmpF = new THREE.Vector3();

    this._buildRunningGear();
    this._buildBodyByType();
    this._buildAnchors();

    // Collapse static meshes per articulated group (body, axles, and already-merged wheels)
    // Cuts each wagon from ~80-110 draw calls down to ~14-18 with zero visual change!
    mergeStaticGroupByMaterial(this.bodyTiltGroup);
    mergeStaticGroupByMaterial(this.frontAxlePivot);
    mergeStaticGroupByMaterial(this.rearAxleGroup);
  }

  _buildRunningGear() {
    const s = this.spec;
    const halfWB = s.wheelBase * 0.5;
    const halfTrack = s.trackWidth * 0.5;

    // Front steering axle pivot (rotates around Y when turning!)
    this.frontAxlePivot.position.set(0, s.frontWheelRadius, halfWB);
    this.bodyTiltGroup.add(this.frontAxlePivot);

    const frontAxleBeam = new THREE.Mesh(
      new THREE.BoxGeometry(s.trackWidth + 0.12, 0.08, 0.08),
      this.mats.woodTrim
    );
    frontAxleBeam.castShadow = true;
    this.frontAxlePivot.add(frontAxleBeam);

    // Fifth-wheel iron turntable ring
    const fifthWheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.025, 6, 16),
      this.mats.iron
    );
    fifthWheel.rotation.x = Math.PI * 0.5;
    fifthWheel.position.y = 0.08;
    this.frontAxlePivot.add(fifthWheel);

    // Front wheels
    this.wheels.fl = buildSpokedWheel(s.frontWheelRadius, { woodMat: this.mats.woodTrim, ironMat: this.mats.iron, spokes: 10 });
    this.wheels.fl.position.set(-halfTrack, 0, 0);
    this.wheels.fr = buildSpokedWheel(s.frontWheelRadius, { woodMat: this.mats.woodTrim, ironMat: this.mats.iron, spokes: 10 });
    this.wheels.fr.position.set(halfTrack, 0, 0);
    this.frontAxlePivot.add(this.wheels.fl, this.wheels.fr);

    // Shafts (1-horse) or Draft Tongue + Doubletree (2-horse / 4-horse) mounted to frontAxlePivot!
    if (s.maxHorses === 1) {
      // Twin curved shafts framing the single horse
      const shaftLen = 2.25;
      for (const side of [-1, 1]) {
        const shaft = new THREE.Mesh(
          new THREE.BoxGeometry(0.055, 0.06, shaftLen),
          this.mats.woodTrim
        );
        shaft.position.set(side * 0.42, 0.18, shaftLen * 0.5 + 0.10);
        shaft.rotation.x = -0.06;
        shaft.castShadow = true;
        this.frontAxlePivot.add(shaft);
      }
      // Whiffletree crossbar + iron hitch rings
      const whiffle = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.055, 0.07), this.mats.woodTrim);
      whiffle.position.set(0, 0.12, 0.42);
      this.frontAxlePivot.add(whiffle);
    } else {
      // Heavy center draft tongue + doubletree + twin whiffletrees
      const tongueLen = s.maxHorses >= 4 ? 5.2 : 2.95;
      const tongue = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.048, tongueLen, 8),
        this.mats.woodTrim
      );
      tongue.rotation.x = Math.PI * 0.5;
      tongue.position.set(0, 0.16, tongueLen * 0.5 + 0.12);
      tongue.castShadow = true;
      this.frontAxlePivot.add(tongue);

      // Doubletree behind wheelers
      const doubletree = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.065, 0.08), this.mats.woodTrim);
      doubletree.position.set(0, 0.14, 0.65);
      this.frontAxlePivot.add(doubletree);

      for (const sx of [-0.62, 0.62]) {
        const wt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.048, 0.055), this.mats.woodTrim);
        wt.position.set(sx, 0.14, 0.80);
        this.frontAxlePivot.add(wt);
      }

      // Neck yoke crossbar at tongue tip
      const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.38, 8), this.mats.woodTrim);
      yoke.rotation.z = Math.PI * 0.5;
      yoke.position.set(0, 0.22, 2.85);
      this.frontAxlePivot.add(yoke);

      // Lead swingletree bar for 4-horse stagecoach leaders
      if (s.maxHorses >= 4) {
        const leadBar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.055, 0.07), this.mats.woodTrim);
        leadBar.position.set(0, 0.18, 3.45);
        this.frontAxlePivot.add(leadBar);
      }
    }

    // Rear fixed axle
    this.rearAxleGroup.position.set(0, s.rearWheelRadius, -halfWB);
    this.bodyTiltGroup.add(this.rearAxleGroup);

    const rearAxleBeam = new THREE.Mesh(
      new THREE.BoxGeometry(s.trackWidth + 0.14, 0.085, 0.085),
      this.mats.woodTrim
    );
    rearAxleBeam.castShadow = true;
    this.rearAxleGroup.add(rearAxleBeam);

    this.wheels.rl = buildSpokedWheel(s.rearWheelRadius, { woodMat: this.mats.woodTrim, ironMat: this.mats.iron, spokes: 12 });
    this.wheels.rl.position.set(-halfTrack, 0, 0);
    this.wheels.rr = buildSpokedWheel(s.rearWheelRadius, { woodMat: this.mats.woodTrim, ironMat: this.mats.iron, spokes: 12 });
    this.wheels.rr.position.set(halfTrack, 0, 0);
    this.rearAxleGroup.add(this.wheels.rl, this.wheels.rr);

    // Longitudinal undercarriage reach beams + elliptical iron leaf springs
    for (const side of [-1, 1]) {
      const reach = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.065, s.wheelBase + 0.18),
        this.mats.woodTrim
      );
      reach.position.set(side * (halfTrack * 0.48), (s.frontWheelRadius + s.rearWheelRadius) * 0.5 + 0.04, 0);
      this.bodyTiltGroup.add(reach);

      // Elliptical iron springs over front and rear axles
      for (const zPos of [halfWB, -halfWB]) {
        const spring = new THREE.Mesh(
          new THREE.TorusGeometry(0.24, 0.022, 5, 14),
          this.mats.iron
        );
        spring.scale.set(0.35, 0.45, 1.45);
        spring.rotation.y = Math.PI * 0.5;
        spring.position.set(side * (halfTrack * 0.62), (zPos > 0 ? s.frontWheelRadius : s.rearWheelRadius) + 0.13, zPos);
        this.bodyTiltGroup.add(spring);
      }
    }
  }

  _addBrassLantern(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.025), this.mats.iron);
    g.add(bracket);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.08, 6), this.mats.brass);
    cap.position.y = 0.12;
    g.add(cap);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.10), this.mats.lanternGlow);
    housing.position.y = 0.03;
    g.add(housing);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.05, 6), this.mats.brass);
    base.position.y = -0.06;
    g.add(base);
    this.bodyTiltGroup.add(g);
    this.lanternAnchors.push(g);
  }

  /**
   * Registers this wagon's brass carriage lanterns with DayNightLighting's pooled virtual lights
   * and emissive glass registry (zero extra GPU shader cost, illuminates the road dynamically at night!).
   */
  registerLights(lighting) {
    if (!lighting || this._lightsRegistered) return;
    this._lightsRegistered = true;

    lighting.registerEmissiveGlass(this.mats.lanternGlow, {
      maxEmissive: 1.95,
      alwaysOn: false
    });

    if (this.lanternAnchors.length === 0) return;

    // Place a single dynamic warm carriage light anchor centered at the front lantern height so moving wagons cast bright warm light!
    let avgX = 0, avgY = 0, avgZ = 0;
    for (let i = 0; i < this.lanternAnchors.length; i++) {
      avgX += this.lanternAnchors[i].position.x;
      avgY += this.lanternAnchors[i].position.y;
      avgZ += this.lanternAnchors[i].position.z;
    }
    const n = this.lanternAnchors.length;
    const lightAnchor = new THREE.Object3D();
    lightAnchor.position.set(avgX / n, avgY / n + 0.08, avgZ / n + 0.35);
    this.bodyTiltGroup.add(lightAnchor);

    lighting.registerVirtualLight(lightAnchor, {
      color: 0xffb35a,
      baseIntensity: n >= 2 ? 17 : 13,
      distance: n >= 2 ? 24 : 20,
      flickerSpeed: 6.4,
      flickerAmp: 0.08,
      alwaysOn: false,
      castShadow: false,
      dynamic: true
    });
  }

  _buildBodyByType() {
    const id = this.spec.id;
    if (id === 'buckboard') this._buildBuckboardBody();
    else if (id === 'buggy') this._buildBuggyBody();
    else if (id === 'prairie_schooner') this._buildPrairieSchoonerBody();
    else if (id === 'stagecoach') this._buildStagecoachBody();
  }

  _buildBuckboardBody() {
    const g = this.bodyTiltGroup;
    const bedY = 0.72;

    // Wooden plank flatbed
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 2.72), this.mats.wood);
    bed.position.set(0, bedY, -0.05);
    bed.castShadow = true;
    bed.receiveShadow = true;
    g.add(bed);

    // Low slatted side rails + iron corner brackets
    for (const side of [-1, 1]) {
      const sideBoard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 2.66), this.mats.wood);
      sideBoard.position.set(side * 0.65, bedY + 0.21, -0.05);
      sideBoard.castShadow = true;
      g.add(sideBoard);

      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.045, 2.70), this.mats.woodTrim);
      topRail.position.set(side * 0.65, bedY + 0.39, -0.05);
      g.add(topRail);

      for (const pz of [-1.20, -0.35, 0.45, 1.18]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.04), this.mats.iron);
        strut.position.set(side * 0.68, bedY + 0.21, pz);
        g.add(strut);
      }
    }

    // Slanted front footboard/dashboard & rear tailgate
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.56, 0.06), this.mats.woodTrim);
    dash.position.set(0, bedY + 0.29, 1.28);
    dash.rotation.x = 0.22;
    dash.castShadow = true;
    g.add(dash);

    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.34, 0.055), this.mats.wood);
    tailgate.position.set(0, bedY + 0.20, -1.38);
    tailgate.castShadow = true;
    g.add(tailgate);

    // Elevated spring driver's bench + leather cushion + iron armrests
    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.28, 0.46), this.mats.woodTrim);
    benchBase.position.set(0, bedY + 0.18, 0.62);
    g.add(benchBase);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.10, 0.44), this.mats.seat);
    cushion.position.set(0, bedY + 0.36, 0.62);
    cushion.castShadow = true;
    g.add(cushion);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.34, 0.07), this.mats.seat);
    backrest.position.set(0, bedY + 0.55, 0.40);
    backrest.rotation.x = -0.14;
    backrest.castShadow = true;
    g.add(backrest);

    // Iron brake lever on right side
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.68, 6), this.mats.iron);
    brake.position.set(0.72, bedY + 0.42, 0.72);
    brake.rotation.x = 0.26;
    g.add(brake);

    // Supply crate & rolled tarp in rear bed (leaving room for passenger!)
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.48), this.mats.crate);
    crate.position.set(0.32, bedY + 0.23, -0.92);
    crate.castShadow = true;
    g.add(crate);

    this._addBrassLantern(0.72, bedY + 0.46, 1.24);
  }

  _buildBuggyBody() {
    const g = this.bodyTiltGroup;
    const floorY = 0.80;

    // Sleek lacquered carriage tub
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 2.05), this.mats.wood);
    floor.position.set(0, floorY, 0.0);
    floor.castShadow = true;
    g.add(floor);

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 1.98), this.mats.wood);
      panel.position.set(side * 0.59, floorY + 0.24, -0.02);
      panel.castShadow = true;
      g.add(panel);

      // Crimson pinstripe molding
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.055, 1.96), this.mats.woodTrim);
      stripe.position.set(side * 0.59, floorY + 0.36, -0.02);
      g.add(stripe);

      // Iron boarding step
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.22), this.mats.iron);
      step.position.set(side * 0.74, floorY - 0.16, 0.38);
      g.add(step);
    }

    // Curved front dashboard + brass rail
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.64, 0.065), this.mats.accent);
    dash.position.set(0, floorY + 0.36, 0.98);
    dash.rotation.x = 0.26;
    dash.castShadow = true;
    g.add(dash);

    const dashRail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.18, 8), this.mats.brass);
    dashRail.rotation.z = Math.PI * 0.5;
    dashRail.position.set(0, floorY + 0.70, 1.07);
    g.add(dashRail);

    // Tufted crimson leather bench seat
    const seatBox = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.28, 0.54), this.mats.wood);
    seatBox.position.set(0, floorY + 0.18, 0.02);
    g.add(seatBox);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.11, 0.52), this.mats.seat);
    cushion.position.set(0, floorY + 0.36, 0.02);
    g.add(cushion);

    const back = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.44, 0.09), this.mats.seat);
    back.position.set(0, floorY + 0.58, -0.22);
    back.rotation.x = -0.12;
    g.add(back);

    // Folding phaeton sun hood (arches cleanly BEHIND and OVERHEAD, leaving the +Z front completely open!)
    const hoodGeo = new THREE.CylinderGeometry(0.74, 0.74, 1.16, 14, 1, true, Math.PI * 0.96, Math.PI * 0.60);
    hoodGeo.rotateZ(Math.PI * 0.5);
    const hood = new THREE.Mesh(hoodGeo, this.mats.accent);
    hood.position.set(0, floorY + 0.76, -0.18);
    hood.castShadow = true;
    g.add(hood);

    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.78, 6), this.mats.iron);
      arm.position.set(side * 0.62, floorY + 0.78, -0.22);
      arm.rotation.x = -0.28;
      g.add(arm);
    }

    // Rear sloped luggage trunk
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.36, 0.58), this.mats.wood);
    trunk.position.set(0, floorY + 0.22, -0.72);
    trunk.castShadow = true;
    g.add(trunk);

    this._addBrassLantern(-0.67, floorY + 0.58, 0.92);
    this._addBrassLantern(0.67, floorY + 0.58, 0.92);
  }

  _buildPrairieSchoonerBody() {
    const g = this.bodyTiltGroup;
    const bedY = 0.88;

    // Deep flared wooden wagon box
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.10, 3.68), this.mats.wood);
    floor.position.set(0, bedY, -0.05);
    floor.castShadow = true;
    floor.receiveShadow = true;
    g.add(floor);

    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 3.62), this.mats.wood);
      wall.position.set(side * 0.76, bedY + 0.40, -0.05);
      wall.rotation.z = side * -0.09; // Classic outward prairie flare!
      wall.castShadow = true;
      g.add(wall);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 3.66), this.mats.woodTrim);
      trim.position.set(side * 0.80, bedY + 0.76, -0.05);
      g.add(trim);
    }

    // Front bulkhead & rear boarding tailgate
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.68, 0.08), this.mats.woodTrim);
    frontWall.position.set(0, bedY + 0.38, 1.72);
    g.add(frontWall);

    const rearGate = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.44, 0.07), this.mats.wood);
    rearGate.position.set(0, bedY + 0.26, -1.86);
    g.add(rearGate);

    // High front driver's box & bench
    const driverBench = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.44), this.mats.seat);
    driverBench.position.set(0, bedY + 0.50, 1.32);
    driverBench.castShadow = true;
    g.add(driverBench);

    const footBoard = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.07, 0.38), this.mats.woodTrim);
    footBoard.position.set(0, bedY + 0.16, 1.88);
    footBoard.rotation.x = 0.22;
    g.add(footBoard);

    // Iconic ribbed canvas bonnet / tilt (5 wooden hoops + arched weathered canvas!)
    const hoopRadius = 0.88;
    const canopyLen = 3.25;
    const canopyGeo = new THREE.CylinderGeometry(hoopRadius, hoopRadius, canopyLen, 18, 1, true, -Math.PI * 0.52, Math.PI * 1.04);
    canopyGeo.rotateZ(Math.PI * 0.5);
    canopyGeo.rotateY(Math.PI * 0.5);
    const canopy = new THREE.Mesh(canopyGeo, this.mats.accent);
    canopy.position.set(0, bedY + 0.86, -0.22);
    canopy.scale.set(0.95, 1.12, 1.0);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    g.add(canopy);

    for (let i = 0; i < 5; i++) {
      const hz = -1.78 + i * 0.78;
      const hoop = new THREE.Mesh(
        new THREE.TorusGeometry(hoopRadius * 0.96, 0.024, 6, 18, Math.PI),
        this.mats.woodTrim
      );
      hoop.position.set(0, bedY + 0.84, hz);
      hoop.scale.set(0.94, 1.12, 1.0);
      g.add(hoop);
    }

    // Slung oak water barrel on left side + supply crates inside bed
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.62, 12), this.mats.woodTrim);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(-0.96, bedY + 0.34, 0.25);
    barrel.castShadow = true;
    g.add(barrel);

    const crateA = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.54), this.mats.crate);
    crateA.position.set(-0.42, bedY + 0.26, -1.22);
    g.add(crateA);

    const crateB = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.48), this.mats.crate);
    crateB.position.set(0.44, bedY + 0.23, -1.18);
    g.add(crateB);

    this._addBrassLantern(-0.84, bedY + 0.74, 1.66);
    this._addBrassLantern(0.84, bedY + 0.74, 1.66);
  }

  _buildStagecoachBody() {
    const g = this.bodyTiltGroup;
    const floorY = 0.94;

    // Thoroughbrace leather suspension beams
    for (const side of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.85), this.mats.accent);
      brace.position.set(side * 0.68, floorY - 0.10, -0.05);
      g.add(brace);
    }

    // Crimson passenger cabin (lower curved tub + windowed upper frame + roof)
    const lowerCabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.62, 1.98), this.mats.wood);
    lowerCabin.position.set(0, floorY + 0.31, -0.22);
    lowerCabin.castShadow = true;
    g.add(lowerCabin);

    // Gold trim beltline
    const goldBelt = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.075, 2.02), this.mats.woodTrim);
    goldBelt.position.set(0, floorY + 0.62, -0.22);
    g.add(goldBelt);

    // Window pillars (4 corners + center mullions so interior passenger can see out!)
    for (const sx of [-0.74, 0.74]) {
      for (const sz of [-1.16, -0.58, 0.14, 0.72]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.66, 0.08), this.mats.wood);
        post.position.set(sx, floorY + 0.96, sz);
        post.castShadow = true;
        g.add(post);
      }
      // Side glass panes
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.56, 1.78), this.mats.glass);
      pane.position.set(sx, floorY + 0.96, -0.22);
      g.add(pane);

      // Folding iron step below door
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.32), this.mats.iron);
      step.position.set(sx * 1.18, floorY - 0.22, -0.22);
      g.add(step);
    }

    // Front & rear cabin walls
    for (const sz of [-1.18, 0.74]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.68, 0.08), this.mats.wood);
      wall.position.set(0, floorY + 0.96, sz);
      g.add(wall);
    }

    // Interior facing bench for passenger
    const cabinBench = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 0.44), this.mats.seat);
    cabinBench.position.set(0, floorY + 0.24, -0.45);
    g.add(cabinBench);

    // Roof + brass rooftop baggage railing + strapped steamer trunk
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.11, 2.08), this.mats.accent);
    roof.position.set(0, floorY + 1.33, -0.22);
    roof.castShadow = true;
    g.add(roof);

    const railH = floorY + 1.50;
    for (const sx of [-0.74, 0.74]) {
      const rBar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.92, 6), this.mats.iron);
      rBar.rotation.x = Math.PI * 0.5;
      rBar.position.set(sx, railH, -0.22);
      g.add(rBar);
    }
    const roofTrunk = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.34, 0.52), this.mats.woodTrim);
    roofTrunk.position.set(0, floorY + 1.56, -0.45);
    roofTrunk.castShadow = true;
    g.add(roofTrunk);

    // Rear angled leather luggage boot
    const rearBoot = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.78, 0.72), this.mats.accent);
    rearBoot.position.set(0, floorY + 0.44, -1.56);
    rearBoot.rotation.x = 0.24;
    rearBoot.castShadow = true;
    g.add(rearBoot);

    // High front driver's box + leather boot + iron footrest
    const frontBoot = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.88, 0.96), this.mats.accent);
    frontBoot.position.set(0, floorY + 0.52, 1.24);
    frontBoot.castShadow = true;
    g.add(frontBoot);

    const driverBoxSeat = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.14, 0.48), this.mats.seat);
    driverBoxSeat.position.set(0, floorY + 1.04, 1.32);
    driverBoxSeat.castShadow = true;
    g.add(driverBoxSeat);

    const driverFoot = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.44), this.mats.woodTrim);
    driverFoot.position.set(0, floorY + 0.64, 1.78);
    driverFoot.rotation.x = 0.32;
    g.add(driverFoot);

    this._addBrassLantern(-0.82, floorY + 1.18, 1.48);
    this._addBrassLantern(0.82, floorY + 1.18, 1.48);
  }

  _buildAnchors() {
    const s = this.spec;
    this.driverAnchor.position.set(s.driverSeat.x, s.driverSeat.y, s.driverSeat.z);
    this.bodyTiltGroup.add(this.driverAnchor);

    this.driverReinAnchorL.position.set(s.driverSeat.x - 0.18, s.driverSeat.y + 0.48, s.driverSeat.z + 0.35);
    this.driverReinAnchorR.position.set(s.driverSeat.x + 0.18, s.driverSeat.y + 0.48, s.driverSeat.z + 0.35);
    this.bodyTiltGroup.add(this.driverReinAnchorL, this.driverReinAnchorR);

    this.passengerAnchor.position.set(s.passengerSeat.x, s.passengerSeat.y, s.passengerSeat.z);
    this.bodyTiltGroup.add(this.passengerAnchor);

    this.slotAnchors = s.hitchSlots.map((slot) => {
      const node = new THREE.Group();
      node.position.set(slot.x, 0, slot.z - s.wheelBase * 0.5);
      this.frontAxlePivot.add(node);

      const traceL = new THREE.Group();
      traceL.position.set(slot.traceAnchorL[0], slot.traceAnchorL[1] - s.frontWheelRadius, slot.traceAnchorL[2] - s.wheelBase * 0.5);
      this.frontAxlePivot.add(traceL);

      const traceR = new THREE.Group();
      traceR.position.set(slot.traceAnchorR[0], slot.traceAnchorR[1] - s.frontWheelRadius, slot.traceAnchorR[2] - s.wheelBase * 0.5);
      this.frontAxlePivot.add(traceR);

      return { slot, node, traceL, traceR };
    });
  }

  getHitchedCount() {
    let count = 0;
    for (let i = 0; i < this.hitchedHorses.length; i++) {
      if (this.hitchedHorses[i]) count++;
    }
    return count;
  }

  getCargoSlotCapacity() {
    return (this.cargoPacks || 0) * 16.0;
  }

  getCargoUsedSlots() {
    let used = 0;
    for (const [id, qty] of this.cargoInventory.entries()) {
      if (qty > 0) used += getItemSize(id) * qty;
    }
    return Math.round(used * 10) / 10;
  }

  canCarryInCargo(itemId, qty = 1) {
    const need = getItemSize(itemId) * Math.max(1, qty);
    return this.getCargoUsedSlots() + need <= this.getCargoSlotCapacity() + 0.001;
  }

  findEmptyHitchSlot() {
    for (let i = 0; i < this.hitchedHorses.length; i++) {
      if (!this.hitchedHorses[i]) return i;
    }
    return -1;
  }

  hitchHorse(horseRef) {
    const existing = this.hitchedHorses.indexOf(horseRef);
    if (existing !== -1) return existing;
    const idx = this.findEmptyHitchSlot();
    if (idx === -1) return -1;
    this.hitchedHorses[idx] = horseRef;
    return idx;
  }

  unhitchHorse(horseRef) {
    const idx = this.hitchedHorses.indexOf(horseRef);
    if (idx === -1) return false;
    this.hitchedHorses[idx] = null;
    this._traceRopes[idx].left.mesh.visible = false;
    this._traceRopes[idx].right.mesh.visible = false;
    this._reinRopes[idx].left.mesh.visible = false;
    this._reinRopes[idx].right.mesh.visible = false;
    return true;
  }

  getSlotWorldPosition(slotIndex, outVec) {
    const anchor = this.slotAnchors[slotIndex];
    if (!anchor) return outVec.copy(this.position);
    this.group.updateMatrixWorld(true);
    return anchor.node.getWorldPosition(outVec);
  }

  getDriverWorldPosition(outVec) {
    this.group.updateMatrixWorld(true);
    return this.driverAnchor.getWorldPosition(outVec);
  }

  getPassengerWorldPosition(outVec) {
    this.group.updateMatrixWorld(true);
    return this.passengerAnchor.getWorldPosition(outVec);
  }

  localToWorldPoint(lx, ly, lz, outVec) {
    this.group.updateMatrixWorld(true);
    return outVec.set(lx, ly, lz).applyMatrix4(this.group.matrixWorld);
  }

  /**
   * Syncs transform, front steering axle, wheel spin, terrain slope alignment,
   * and dynamic leather harness traces & driving reins!
   */
  updateVisuals(dt, { driverLeftHand = null, driverRightHand = null } = {}) {
    this.group.position.copy(this.position);
    this.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // Pivot front steering axle smoothly
    this.frontAxlePivot.rotation.y = this.steerAngle;

    // Spin spoked wheels accurately based on signed forward travel
    const travel = this.speed * dt;
    this.wheelSpinFront += travel / this.spec.frontWheelRadius;
    this.wheelSpinRear += travel / this.spec.rearWheelRadius;
    this.wheels.fl.rotation.x = this.wheelSpinFront;
    this.wheels.fr.rotation.x = this.wheelSpinFront;
    this.wheels.rl.rotation.x = this.wheelSpinRear;
    this.wheels.rr.rotation.x = this.wheelSpinRear;

    // Update harness traces & driving reins for every hitched horse
    this.group.updateMatrixWorld(true);
    const reinStartL = driverLeftHand || this.driverReinAnchorL.getWorldPosition(this._tmpC);
    const reinStartR = driverRightHand || this.driverReinAnchorR.getWorldPosition(this._tmpD);

    for (let i = 0; i < this.hitchedHorses.length; i++) {
      const h = this.hitchedHorses[i];
      if (!h || !h.rig) {
        this._traceRopes[i].left.mesh.visible = false;
        this._traceRopes[i].right.mesh.visible = false;
        this._reinRopes[i].left.mesh.visible = false;
        this._reinRopes[i].right.mesh.visible = false;
        continue;
      }

      const anchors = this.slotAnchors[i];
      h.rig.getCollarAnchorWorldPositions(this._tmpA, this._tmpB);

      const wagL = anchors.traceL.getWorldPosition(this._tmpE);
      const wagR = anchors.traceR.getWorldPosition(this._tmpF);
      this._traceRopes[i].left.setEndpoints(wagL, this._tmpA, 0.06);
      this._traceRopes[i].right.setEndpoints(wagR, this._tmpB, 0.06);

      // Driving reins from driver's hands (or front box) to horse's bridle!
      const bridlePos = h.rig.getBridleAnchorWorldPosition(this._tmpA);
      this._reinRopes[i].left.setEndpoints(reinStartL, bridlePos, 0.14);
      this._reinRopes[i].right.setEndpoints(reinStartR, bridlePos, 0.14);
    }
  }

  dispose() {
    this._traceRopes.forEach((r) => { r.left.dispose(); r.right.dispose(); });
    this._reinRopes.forEach((r) => { r.left.dispose(); r.right.dispose(); });
    Object.values(this.mats).forEach((m) => m.dispose());
  }
}

export function createWagonRig(typeId, opts) {
  return new WagonRig(typeId, opts);
}
