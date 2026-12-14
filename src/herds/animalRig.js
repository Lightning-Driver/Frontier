// Stylized Procedural 3D Quadruped Rigs for Plains Buffalo & Longhorn Cattle
// - Distinct species silhouettes (massive shaggy buffalo hump vs. wide-horned longhorns)
// - Distinct bull/cow/steer body morphs, horn spans, procedural Canvas coat patterns & brand marks
// - Expressive procedural states: Graze, Alert, Walk/Trot/Stampede, Charge (horns lowered!), Tripped & Dead
// - Simplified 3-zone anatomical hitboxes (Head, Chest Vitals, Body) wired cleanly into CombatSystem!

import * as THREE from 'three';
import { ANIMAL_SPECIES } from './animalSchema.js';
import { mergeStaticGroupByMaterial } from '../world/village/meshOptimizer.js';

function createSeededRand(seed) {
  let s = (seed >>> 0) || 1865;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createBovineCoatTexture(rec) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = createSeededRand((rec.seed || 1865) ^ (rec.id * 919));

  ctx.fillStyle = rec.baseHex || '#6c4226';
  ctx.fillRect(0, 0, w, h);

  // Subtle stylized coat hair strokes
  ctx.strokeStyle = 'rgba(0,0,0,0.09)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 180; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 6, y + 10 + rand() * 14);
    ctx.stroke();
  }

  if (rec.pattern === 'piebald') {
    ctx.fillStyle = rec.patchHex || '#4e2715';
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 26 + rand() * 38, 18 + rand() * 30, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (rec.pattern === 'roan') {
    ctx.fillStyle = rec.patchHex || '#dfd4c4';
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < 140; i++) {
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * h, 3 + rand() * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;
  } else if (rec.pattern === 'brindle') {
    ctx.fillStyle = rec.patchHex || '#2c190f';
    ctx.globalAlpha = 0.45;
    for (let x = 0; x < w; x += 14) {
      ctx.fillRect(x + (rand() - 0.5) * 5, 0, 5 + rand() * 4, h);
    }
    ctx.globalAlpha = 1.0;
  } else if (rec.pattern === 'whiteface') {
    // Pale underside stripe for classic Hereford contrast
    ctx.fillStyle = rec.patchHex || '#ede4d5';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
  } else if (rec.pattern === 'dun') {
    ctx.fillStyle = rec.patchHex || '#4b331d';
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 0, w, 26);
    ctx.globalAlpha = 1.0;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AnimalRig {
  constructor(record) {
    this.record = record;
    this.species = record.species || ANIMAL_SPECIES.LONGHORN;
    this.group = new THREE.Group();
    this.group.name = `AnimalRig_${this.species}_${record.id}`;

    this.joints = {};
    this._hitboxMeshes = [];
    this._brandMarkMesh = null;
    this._coatTex = null;
    this._mats = [];
    this._animTime = (record.id || 0) * 1.37;
    this._gaitPhase = (record.id || 0) * 0.85;

    this._build();
  }

  _trackMat(mat) {
    this._mats.push(mat);
    return mat;
  }

  _build() {
    const rec = this.record;
    const isBuffalo = this.species === ANIMAL_SPECIES.BUFFALO;
    const isBull = rec.gender === 'bull';
    const sc = rec.scale || 1.0;
    const hump = rec.humpSize || 1.0;
    const hornSpan = rec.hornSpan || 1.0;

    this._coatTex = createBovineCoatTexture(rec);
    const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._coatTex,
      roughness: isBuffalo ? 0.96 : 0.86,
      flatShading: true
    }));
    const maneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: rec.maneHex || rec.baseHex || '#2c1c12',
      roughness: 0.96,
      flatShading: true
    }));
    const headMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: rec.pattern === 'whiteface' ? (rec.patchHex || '#eee6d8') : (isBuffalo ? (rec.maneHex || '#24170f') : (rec.baseHex || '#6c4226')),
      roughness: 0.88,
      flatShading: true
    }));
    const muzzleMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: isBuffalo ? '#1a1514' : (rec.pattern === 'whiteface' || rec.coatId === 'cream_charolais' ? '#b8857a' : '#2a2220'),
      roughness: 0.72,
      flatShading: true
    }));
    const hornMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: isBuffalo ? '#1f1c1b' : '#ded2b8',
      roughness: 0.55,
      flatShading: true
    }));
    const hoofMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: '#1b1817',
      roughness: 0.75,
      flatShading: true
    }));
    const brandMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: '#22150e',
      emissive: '#351708',
      emissiveIntensity: 0.15,
      roughness: 0.9
    }));

    // Root body pivot (+Z forward, +Y up)
    const legLen = (isBuffalo ? 0.88 : 0.86) * sc;
    this._bodyBaseY = legLen + (isBuffalo ? 0.34 : 0.28) * sc;

    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, this._bodyBaseY, 0);
    this.group.add(bodyPivot);
    this.joints.body = bodyPivot;

    // 1. Torso / Barrel + Muscular Forequarters / Buffalo Hump
    const barrelW = (isBuffalo ? 0.76 : (isBull ? 0.64 : 0.56)) * sc;
    const barrelH = (isBuffalo ? 0.74 : (isBull ? 0.64 : 0.58)) * sc;
    const barrelL = (isBuffalo ? 1.54 : 1.48) * sc;

    const barrel = new THREE.Mesh(new THREE.BoxGeometry(barrelW, barrelH, barrelL), bodyMat);
    barrel.castShadow = barrel.receiveShadow = true;
    bodyPivot.add(barrel);

    // Shoulder hump (massive shaggy mane on Plains Buffalo; bold crest on Longhorn Bulls)
    if (isBuffalo) {
      const humpMesh = new THREE.Mesh(
        new THREE.BoxGeometry(barrelW * 1.16, barrelH * 0.74 * hump, barrelL * 0.56),
        maneMat
      );
      humpMesh.position.set(0, barrelH * 0.28, barrelL * 0.24);
      humpMesh.castShadow = humpMesh.receiveShadow = true;
      bodyPivot.add(humpMesh);

      // Shaggy front chest ruff
      const ruff = new THREE.Mesh(
        new THREE.BoxGeometry(barrelW * 1.06, barrelH * 0.62, barrelL * 0.34),
        maneMat
      );
      ruff.position.set(0, -barrelH * 0.18, barrelL * 0.32);
      ruff.castShadow = true;
      bodyPivot.add(ruff);
    } else if (isBull) {
      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(barrelW * 1.06, barrelH * 0.44 * hump, barrelL * 0.40),
        bodyMat
      );
      crest.position.set(0, barrelH * 0.22, barrelL * 0.28);
      crest.castShadow = true;
      bodyPivot.add(crest);
    }

    // Visible Hip Brand Mark on right flank (toggled live when branded!)
    const brandMark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16 * sc, 0.16 * sc), brandMat);
    brandMark.position.set(-barrelW * 0.505, 0.04 * sc, -barrelL * 0.28);
    brandMark.visible = Boolean(rec.brand);
    bodyPivot.add(brandMark);
    this._brandMarkMesh = brandMark;

    // 2. Neck & Head Pivot (smooth grazing / alert / lowered-horns charge!)
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, (isBuffalo ? 0.04 : 0.12) * sc, barrelL * 0.46);
    bodyPivot.add(neckPivot);
    this.joints.neck = neckPivot;

    const neckLen = (isBuffalo ? 0.32 : 0.40) * sc;
    const neckMesh = new THREE.Mesh(
      new THREE.BoxGeometry(barrelW * (isBuffalo ? 0.84 : 0.56), barrelH * (isBuffalo ? 0.74 : 0.58), neckLen),
      isBuffalo ? maneMat : bodyMat
    );
    neckMesh.position.set(0, 0.02 * sc, neckLen * 0.42);
    neckMesh.castShadow = true;
    neckPivot.add(neckMesh);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, (isBuffalo ? -0.05 : 0.06) * sc, neckLen * 0.85);
    neckPivot.add(headPivot);
    this.joints.head = headPivot;

    const headW = (isBuffalo ? 0.44 : 0.32) * sc;
    const headH = (isBuffalo ? 0.44 : 0.34) * sc;
    const headL = (isBuffalo ? 0.46 : 0.48) * sc;
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(headW, headH, headL), headMat);
    headMesh.position.set(0, -0.04 * sc, headL * 0.38);
    headMesh.castShadow = true;
    headPivot.add(headMesh);

    // Muzzle & Buffalo Beard
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(headW * 0.78, headH * 0.56, headL * 0.36), muzzleMat);
    muzzle.position.set(0, -0.10 * sc, headL * 0.80);
    headPivot.add(muzzle);

    if (isBuffalo) {
      const beard = new THREE.Mesh(new THREE.ConeGeometry(0.14 * sc, 0.34 * sc, 6), maneMat);
      beard.rotation.x = Math.PI;
      beard.position.set(0, -0.32 * sc, headL * 0.46);
      headPivot.add(beard);
    }

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.16 * sc, 0.06 * sc, 0.08 * sc), headMat);
      ear.position.set(side * (headW * 0.56), 0.10 * sc, 0.08 * sc);
      ear.rotation.z = side * 0.25;
      headPivot.add(ear);
    }

    // Iconic Horns (curved short black horns on Buffalo; sweeping wide horns on Longhorn Cattle!)
    for (const side of [-1, 1]) {
      const hornGrp = new THREE.Group();
      hornGrp.position.set(side * headW * 0.46, 0.14 * sc, 0.12 * sc);
      if (isBuffalo) {
        const h1 = new THREE.Mesh(new THREE.ConeGeometry(0.055 * sc, 0.28 * sc * hornSpan, 6), hornMat);
        h1.rotation.z = -side * 1.12;
        h1.position.set(side * 0.10 * sc, 0.08 * sc, 0.03 * sc);
        hornGrp.add(h1);
      } else {
        // Classic sweeping 1865 Texas Longhorn horns!
        const innerLen = 0.38 * sc * hornSpan;
        const outerLen = 0.28 * sc * hornSpan;
        const h1 = new THREE.Mesh(new THREE.CylinderGeometry(0.026 * sc, 0.044 * sc, innerLen, 6), hornMat);
        h1.rotation.z = -side * 1.38;
        h1.position.set(side * innerLen * 0.46, 0.04 * sc, 0.02 * sc);
        hornGrp.add(h1);
        const h2 = new THREE.Mesh(new THREE.ConeGeometry(0.026 * sc, outerLen, 6), hornMat);
        h2.rotation.z = -side * 0.52;
        h2.rotation.x = 0.25;
        h2.position.set(side * (innerLen * 0.94 + outerLen * 0.20), 0.14 * sc, 0.08 * sc);
        hornGrp.add(h2);
      }
      headPivot.add(hornGrp);
    }

    // 3. Four Articulated Legs + Cloven Hooves
    const legW = (isBuffalo ? 0.17 : 0.13) * sc;
    const legOffsets = [
      ['fl', -barrelW * 0.36, -barrelH * 0.34,  barrelL * 0.34],
      ['fr',  barrelW * 0.36, -barrelH * 0.34,  barrelL * 0.34],
      ['bl', -barrelW * 0.35, -barrelH * 0.34, -barrelL * 0.36],
      ['br',  barrelW * 0.35, -barrelH * 0.34, -barrelL * 0.36]
    ];
    for (const [key, lx, ly, lz] of legOffsets) {
      const piv = new THREE.Group();
      piv.position.set(lx, ly, lz);
      bodyPivot.add(piv);
      const upper = new THREE.Mesh(
        new THREE.BoxGeometry(legW, legLen * 0.90, legW),
        (isBuffalo && key.startsWith('f')) ? maneMat : bodyMat
      );
      upper.position.y = -legLen * 0.45;
      upper.castShadow = true;
      piv.add(upper);
      const hoof = new THREE.Mesh(new THREE.BoxGeometry(legW * 1.06, legLen * 0.14, legW * 1.12), hoofMat);
      hoof.position.y = -legLen * 0.93;
      piv.add(hoof);
      this.joints[key] = piv;
    }

    // 4. Tail with Dark Tuft
    const tailPiv = new THREE.Group();
    tailPiv.position.set(0, barrelH * 0.22, -barrelL * 0.50);
    bodyPivot.add(tailPiv);
    const tailShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * sc, 0.02 * sc, 0.62 * sc, 5), bodyMat);
    tailShaft.position.set(0, -0.30 * sc, -0.04 * sc);
    tailShaft.rotation.x = -0.18;
    tailPiv.add(tailShaft);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.055 * sc, 0.18 * sc, 5), maneMat);
    tuft.rotation.x = Math.PI;
    tuft.position.set(0, -0.62 * sc, -0.09 * sc);
    tailPiv.add(tuft);
    this.joints.tail = tailPiv;

    // Collapse static meshes on head and legs before attaching invisible combat hitboxes
    mergeStaticGroupByMaterial(headPivot);
    mergeStaticGroupByMaterial(this.joints.fl);
    mergeStaticGroupByMaterial(this.joints.fr);
    mergeStaticGroupByMaterial(this.joints.bl);
    mergeStaticGroupByMaterial(this.joints.br);

    // 5. Simplified Anatomical Hitboxes for CombatSystem Ballistics (Head / Chest Vitals / Body)
    const hbMat = this._trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    const addHb = (parent, w, h, d, x, y, z, zoneId, label, damageMult, fatalChance) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hbMat);
      mesh.position.set(x, y, z);
      mesh.userData.hitboxZone = {
        zoneId,
        label,
        damageMult,
        fatalChance,
        bleedRate: zoneId === 'vitals' ? 5.5 : 2.2
      };
      parent.add(mesh);
      this._hitboxMeshes.push(mesh);
    };
    addHb(headPivot, headW * 1.25, headH * 1.25, headL * 1.25, 0, -0.04 * sc, headL * 0.36, 'head', 'Animal Head', 2.8, 0.92);
    addHb(bodyPivot, barrelW * 1.12, barrelH * 1.05, barrelL * 0.45, 0, 0, barrelL * 0.22, 'vitals', 'Heart & Lungs', 2.1, 0.72);
    addHb(bodyPivot, barrelW * 1.08, barrelH * 1.0, barrelL * 0.58, 0, 0, -barrelL * 0.22, 'body', 'Flank / Hindquarters', 1.0, 0.05);
  }

  setBrandVisible(visible) {
    if (this._brandMarkMesh) this._brandMarkMesh.visible = Boolean(visible);
  }

  getHitboxMeshes() {
    return this._hitboxMeshes;
  }

  getNeckAnchorWorldPosition(out = new THREE.Vector3()) {
    this.group.updateMatrixWorld(true);
    if (this.joints.neck) {
      return this.joints.neck.getWorldPosition(out);
    }
    return out.copy(this.group.position).add(new THREE.Vector3(0, 1.15, 0));
  }

  update(dt, { speed = 0, turnVel = 0, state = 'graze' } = {}) {
    const cDt = Math.min(dt, 0.05);
    this._animTime += cDt;
    const t = this._animTime;

    if (state === 'dead') {
      this.joints.body.position.y = 0.34 * (this.record.scale || 1);
      this.joints.body.rotation.set(0, 0, Math.PI * 0.48);
      this.joints.neck.rotation.set(0.15, 0, 0);
      return;
    }

    if (state === 'tripped') {
      // Hogtied / tripped on side from a hard lasso yank — struggling lightly!
      const kick = Math.sin(t * 9.5) * 0.28;
      this.joints.body.position.y = 0.42 * (this.record.scale || 1);
      this.joints.body.rotation.set(0, 0, Math.PI * 0.44 + Math.sin(t * 4.5) * 0.04);
      this.joints.neck.rotation.set(-0.22 + Math.sin(t * 5) * 0.08, 0.25, 0);
      this.joints.fl.rotation.x = 0.45 + kick;
      this.joints.fr.rotation.x = 0.35 - kick;
      this.joints.bl.rotation.x = -0.35 + kick * 0.8;
      this.joints.br.rotation.x = -0.28 - kick * 0.8;
      return;
    }

    const absSpd = Math.abs(speed);
    if (absSpd > 0.25) {
      const freq = THREE.MathUtils.lerp(4.8, 12.2, THREE.MathUtils.clamp(absSpd / 11.0, 0, 1));
      this._gaitPhase += cDt * freq;
      const p = this._gaitPhase;
      const amp = THREE.MathUtils.clamp(0.26 + absSpd * 0.075, 0.28, 0.92);

      this.joints.body.position.y = this._bodyBaseY + Math.abs(Math.sin(p * 2)) * (0.02 + absSpd * 0.008);
      this.joints.body.rotation.set(
        Math.cos(p) * (0.015 + absSpd * 0.004),
        0,
        THREE.MathUtils.clamp(-turnVel * 0.08, -0.14, 0.14)
      );

      this.joints.fl.rotation.x = Math.sin(p) * amp;
      this.joints.fr.rotation.x = Math.sin(p + Math.PI * 0.85) * amp;
      this.joints.bl.rotation.x = Math.sin(p + Math.PI * 1.15) * amp;
      this.joints.br.rotation.x = Math.sin(p + Math.PI * 0.15) * amp;

      // Lower horns menacingly when charging; raise head slightly when bolting/stampeding!
      if (state === 'charge') {
        this.joints.neck.rotation.set(0.62 + Math.sin(p) * 0.08, 0, 0);
        this.joints.head.rotation.set(0.32, 0, 0);
      } else {
        this.joints.neck.rotation.set(
          (state === 'stampede' || state === 'bolt' ? -0.10 : 0.06) + Math.sin(p) * 0.05,
          THREE.MathUtils.clamp(-turnVel * 0.16, -0.25, 0.25),
          0
        );
        this.joints.head.rotation.set(0, 0, 0);
      }
    } else {
      // Idle: Grazing (head down nibbling) vs Alert (head snapped up watching!)
      const isAlert = state === 'alert' || state === 'roped' || state === 'charge';
      const grazeAmt = isAlert ? 0 : 1;
      const breath = Math.sin(t * 1.5);
      this.joints.body.position.y = this._bodyBaseY + breath * 0.008;
      this.joints.body.rotation.set(grazeAmt * 0.05, 0, 0);

      const nibble = grazeAmt > 0.5 ? Math.sin(t * 3.4) * 0.06 : 0;
      this.joints.neck.rotation.set(
        isAlert ? -0.18 : (0.86 + nibble),
        Math.sin(t * 0.45) * 0.08,
        0
      );
      this.joints.head.rotation.set(isAlert ? -0.06 : (0.18 + nibble * 0.6), 0, 0);
      this.joints.fl.rotation.x = -0.10 * grazeAmt;
      this.joints.fr.rotation.x = 0.06 * grazeAmt;
      this.joints.bl.rotation.x = 0;
      this.joints.br.rotation.x = 0.04;
    }

    // Natural tail fly-swish
    this.joints.tail.rotation.z = Math.sin(t * 2.1 + (this.record.id || 0)) * 0.18;
    this.joints.tail.rotation.x = absSpd > 4.5 ? 0.52 : 0.05;
  }

  dispose() {
    if (this._coatTex) this._coatTex.dispose();
    for (let i = 0; i < this._mats.length; i++) this._mats[i].dispose();
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
  }
}

export function createAnimalRig(record) {
  return new AnimalRig(record);
}
