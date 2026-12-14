import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getMacroWorld } from './macroWorld.js';

// Keyframe palette across a 24-hour day for stylized Firewatch/Journey atmosphere
// Lanterns & windows stay completely OFF (0.0) throughout bright daylight (07:15 - 17:15)
const TIME_KEYFRAMES = [
  { h: 0.0,  zenith: 0x070b18, horizon: 0x131d33, fog: 0x101829, sun: 0x6f8ec9, sunInt: 0.22, hemiSky: 0x243454, hemiGnd: 0x121016, hemiInt: 0.42, fogDens: 0.0046, lantern: 1.0 },
  { h: 4.8,  zenith: 0x0d152b, horizon: 0x272a45, fog: 0x22253a, sun: 0x7c96cc, sunInt: 0.20, hemiSky: 0x2c3759, hemiGnd: 0x1a151b, hemiInt: 0.44, fogDens: 0.0048, lantern: 1.0 },
  { h: 6.0,  zenith: 0x2f4d7a, horizon: 0xe68757, fog: 0xd69672, sun: 0xffa66b, sunInt: 1.20, hemiSky: 0x8ea3c7, hemiGnd: 0x5c4333, hemiInt: 0.65, fogDens: 0.0042, lantern: 0.45 },
  { h: 7.25, zenith: 0x3b76b8, horizon: 0xf4cfa0, fog: 0xe0c7a4, sun: 0xffe0b2, sunInt: 2.15, hemiSky: 0xa4c8eb, hemiGnd: 0x6f5b43, hemiInt: 0.78, fogDens: 0.0031, lantern: 0.0 },
  { h: 12.0, zenith: 0x2e6cb8, horizon: 0xb9d8e8, fog: 0xc5d8de, sun: 0xfff6e5, sunInt: 2.60, hemiSky: 0xb7dcff, hemiGnd: 0x6e644c, hemiInt: 0.86, fogDens: 0.0023, lantern: 0.0 },
  { h: 17.1, zenith: 0x3c6ca8, horizon: 0xf0be86, fog: 0xdeb78a, sun: 0xffcf8c, sunInt: 2.10, hemiSky: 0xa7bed9, hemiGnd: 0x705338, hemiInt: 0.73, fogDens: 0.0031, lantern: 0.0 },
  { h: 18.2, zenith: 0x2a325c, horizon: 0xe86c43, fog: 0xc76d50, sun: 0xff7b42, sunInt: 1.25, hemiSky: 0x996570, hemiGnd: 0x4d3027, hemiInt: 0.56, fogDens: 0.0040, lantern: 0.72 },
  { h: 19.3, zenith: 0x131936, horizon: 0x5e3b5c, fog: 0x3a2c44, sun: 0x8c9ad6, sunInt: 0.30, hemiSky: 0x3c3b61, hemiGnd: 0x1d161f, hemiInt: 0.45, fogDens: 0.0047, lantern: 1.0 },
  { h: 21.0, zenith: 0x080c1c, horizon: 0x162038, fog: 0x121a2d, sun: 0x6f8ec9, sunInt: 0.24, hemiSky: 0x243454, hemiGnd: 0x121016, hemiInt: 0.42, fogDens: 0.0046, lantern: 1.0 },
  { h: 24.0, zenith: 0x070b18, horizon: 0x131d33, fog: 0x101829, sun: 0x6f8ec9, sunInt: 0.22, hemiSky: 0x243454, hemiGnd: 0x121016, hemiInt: 0.42, fogDens: 0.0046, lantern: 1.0 }
];

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Stylized atmospheric sky + subtle zero-lag radial sun god-rays
const SKY_FRAGMENT_SHADER = `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uMoonDir;
  uniform float uNightFactor;
  uniform float uTime;

  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    float grad = pow(h, 0.52);
    vec3 col = mix(uHorizonColor, uZenithColor, grad);

    // Warm horizon haze band
    float horizonBand = exp(-abs(dir.y) * 9.0);
    col = mix(col, uHorizonColor * 1.12, horizonBand * 0.38);

    // Sun disc + Mie halo + radial crepuscular rays
    vec3 sDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sDir), 0.0);
    float sunHalo = pow(sunDot, 8.0) * 0.36 + pow(sunDot, 84.0) * 0.55;
    float sunDisc = smoothstep(0.9982, 0.9994, sunDot);

    // Radial rays around the sun (strongest near dawn/morning/golden hour)
    vec3 upRef = abs(sDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 tangent = normalize(cross(upRef, sDir));
    vec3 bitangent = cross(sDir, tangent);
    vec3 delta = dir - sDir * sunDot;
    float angle = atan(dot(delta, bitangent), dot(delta, tangent));
    float rayPattern = 0.5 + 0.5 * sin(angle * 10.0 + uTime * 0.08) * cos(angle * 6.0 - uTime * 0.05);
    float rayMask = pow(sunDot, 5.0) * (1.0 - smoothstep(0.995, 0.9995, sunDot));
    float lowSunBoost = clamp(1.25 - sDir.y * 1.1, 0.25, 1.0);
    float godRays = rayPattern * rayMask * 0.32 * lowSunBoost * clamp(uSunIntensity, 0.0, 1.2);

    col += uSunColor * (sunHalo * uSunIntensity * 0.48 + godRays + sunDisc * 2.2 * clamp(uSunIntensity, 0.0, 1.2));

    // Moon disc + cool subtle glow at night
    float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
    float moonHalo = pow(moonDot, 36.0) * 0.22 * uNightFactor;
    float moonDisc = smoothstep(0.9988, 0.9995, moonDot) * uNightFactor;
    col += vec3(0.82, 0.9, 1.0) * (moonHalo + moonDisc * 1.15);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SHAFT_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHAFT_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    // Soft Fresnel edge fade so cylinder sides never look sharp
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 2.2);

    // Smooth vertical fade: reaches gently to ground (vUv.y = 0) and tapers softly into sky (vUv.y = 1)
    float bottomFade = smoothstep(0.0, 0.22, vUv.y);
    float topFade = 1.0 - smoothstep(0.45, 1.0, vUv.y);
    float verticalFade = bottomFade * topFade;

    float alpha = fresnel * verticalFade * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const _cA = new THREE.Color();
const _cB = new THREE.Color();

function lerpHexColor(target, hexA, hexB, t) {
  _cA.setHex(hexA);
  _cB.setHex(hexB);
  target.copy(_cA).lerp(_cB, t);
}

export class DayNightLighting {
  constructor(scene) {
    this.scene = scene;
    this.timeHours = WORLD_CONFIG.initialTimeHours;
    this.cycleSpeed = 1.0;
    this.paused = false;
    this.elapsed = 0;

    this.localLights = [];
    this.virtualLights = []; // Pooled virtual lights (keeps GPU shader light count constant across huge cities!)
    this.emissiveMaterials = [];
    this.interiorZones = []; // World-space Box3s for building interiors (smooth ambient dimming)
    this.indoorFactor = 0.0;

    // Fixed GPU PointLight pool (7 non-shadow + 1 lazy shadow-casting interior light) -> wide night reach with half the shader loop!
    this._lightPool = [];
    for (let i = 0; i < 7; i++) {
      const pl = new THREE.PointLight(0xffa44a, 0, 20, 2.0);
      pl.visible = true;
      scene.add(pl);
      this._lightPool.push(pl);
    }
    this._shadowLightPool = [];
    {
      const pl = new THREE.PointLight(0xffa44a, 0, 16, 2.0);
      pl.visible = true;
      pl.castShadow = true;
      pl.shadow.mapSize.set(256, 256);
      pl.shadow.camera.near = 0.25;
      pl.shadow.camera.far = 16;
      pl.shadow.bias = -0.002;
      // CRITICAL: Never render 6-face shadow cubemap every frame! Only re-render when the active indoor light changes.
      pl.shadow.autoUpdate = false;
      pl.shadow.needsUpdate = false;
      pl.userData.lastAnchor = null;
      scene.add(pl);
      this._shadowLightPool.push(pl);
    }

    // Exponential atmospheric fog
    this.fog = new THREE.FogExp2(0xe0c7a4, 0.0031);
    scene.fog = this.fog;

    // Hemisphere ambient fill (dims smoothly when player steps indoors for moody interiors)
    this.hemiLight = new THREE.HemisphereLight(0xa4c8eb, 0x6f5b43, 0.78);
    scene.add(this.hemiLight);

    // Primary Sun directional light (tighter 92m frustum at 1024x1024 = crisp shadows + 4x fewer shadow pixels!)
    this.shadowFrustumSize = 96;
    this.shadowMapSize = 1024;
    this.sunLight = new THREE.DirectionalLight(0xffe0b2, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 560;
    const d = this.shadowFrustumSize;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.05;
    this._lastAnchorX = 0;
    this._lastAnchorZ = 0;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Separate Moon directional light (soft unshadowed fill at night — avoids an entire 2nd shadow pass every frame!)
    this.moonLight = new THREE.DirectionalLight(0x7d9bd4, 0.0);
    this.moonLight.castShadow = false;
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Stylized Sky Dome with built-in radial sun god-rays
    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x3b76b8) },
      uHorizonColor: { value: new THREE.Color(0xf4cfa0) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.2) },
      uSunColor: { value: new THREE.Color(0xffe0b2) },
      uSunIntensity: { value: 1.0 },
      uMoonDir: { value: new THREE.Vector3(-0.5, -0.5, -0.2) },
      uNightFactor: { value: 0.0 },
      uTime: { value: 0.0 }
    };

    const skyGeo = new THREE.SphereGeometry(1150, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Lightweight volumetric sunbeam shafts (additive cones oriented along sun rays, zero lag)
    this.sunShafts = this._createSunShafts();
    scene.add(this.sunShafts);

    // Procedural Starfield dome
    this.stars = this._createStarfield();
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // Subtle drifting sunlight dust motes
    this.dust = this._createDustParticles();
    scene.add(this.dust);

    this.update(0, new THREE.Vector3());
  }

  syncFarPlane(cameraFar) {
    if (!Number.isFinite(cameraFar) || cameraFar <= 0) return;
    // Keep sky dome & starfield safely inside the camera far plane at every quality preset
    const targetSkyRadius = Math.max(200, cameraFar * 0.90);
    if (this.skyMesh) {
      this.skyMesh.scale.setScalar(targetSkyRadius / 1150);
    }
    if (this.stars) {
      this.stars.scale.setScalar((targetSkyRadius * 0.92) / 1040);
    }
  }

  _createSunShafts() {
    const group = new THREE.Group();
    this.shaftUniforms = {
      uColor: { value: new THREE.Color(0xffd79a) },
      uOpacity: { value: 0.08 }
    };
    const shaftMat = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERTEX_SHADER,
      fragmentShader: SHAFT_FRAGMENT_SHADER,
      uniforms: this.shaftUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.shaftMaterial = shaftMat;

    // Long shafts anchored low so one end reaches down to the ground/trees
    // while the other stretches high and tapers smoothly into the sky
    const specs = [
      [-32, -26, 11.0, 155],
      [18, -32, 13.5, 165],
      [-10, 28, 12.0, 160],
      [38, 16, 11.5, 150],
      [-46, 10, 13.0, 160]
    ];
    for (const [ox, oz, rad, len] of specs) {
      // Narrower near sun (top), wider toward ground (bottom), base translated to y = -12 so it always meets terrain
      const geo = new THREE.CylinderGeometry(rad * 0.22, rad, len, 14, 1, true);
      geo.translate(0, len * 0.5 - 12, 0);
      const mesh = new THREE.Mesh(geo, shaftMat);
      mesh.position.set(ox, 0, oz);
      group.add(mesh);
    }
    return group;
  }

  _createStarfield() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.08 + v * 0.92);
      const r = 1040;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfff5e4,
      size: 2.2,
      transparent: true,
      opacity: 0.0,
      fog: false,
      depthWrite: false
    });
    return new THREE.Points(geo, mat);
  }

  _createDustParticles() {
    const count = 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 110;
      positions[i * 3 + 1] = 0.6 + Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 110;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffdfad,
      size: 0.14,
      transparent: true,
      opacity: 0.35,
      depthWrite: false
    });
    return new THREE.Points(geo, mat);
  }

  registerLocalLight(light, { baseIntensity = 8, flickerSpeed = 5.5, flickerAmp = 0.12, alwaysOn = false } = {}) {
    // Keep light.visible = true permanently to prevent WebGL shader recompilation freezes!
    light.visible = true;
    this.localLights.push({
      light,
      baseIntensity,
      flickerSpeed,
      flickerAmp,
      alwaysOn,
      phase: Math.random() * Math.PI * 2
    });
  }

  /**
   * Registers a virtual pooled light attached to an Object3D anchor (resolved lazily on update).
   * Allows hundreds of streetlamps & interior lanterns across multiple cities at constant 12-light GPU cost!
   */
  registerVirtualLight(anchorObj, {
    color = 0xffa44a,
    baseIntensity = 10,
    distance = 16,
    flickerSpeed = 5.2,
    flickerAmp = 0.1,
    alwaysOn = false,
    castShadow = false,
    nightCurfew = false, // If true, interior light dims off late at night (closed shops/offices!)
    dynamic = false      // If true, re-reads anchorObj world position every frame (moving wagons/lanterns!)
  } = {}) {
    this.virtualLights.push({
      anchorObj,
      worldPos: new THREE.Vector3(),
      posCached: false,
      color: new THREE.Color(color),
      baseIntensity,
      distance,
      flickerSpeed,
      flickerAmp,
      alwaysOn,
      castShadow,
      nightCurfew,
      dynamic,
      phase: Math.random() * Math.PI * 2
    });
  }

  registerEmissiveGlass(material, {
    maxEmissive = 1.6,
    alwaysOn = false,
    curfewOffStart = null,  // Hour (0..24) when window begins dimming off (e.g., 21.0 or 0.5)
    curfewOffEnd = null,    // Hour (0..24) when window is fully dark
    wakeStart = null,       // Optional pre-dawn hour (e.g., 5.0) when window gradually wakes back up
    wakeEnd = null          // Optional hour (e.g., 5.9) when wake fade completes
  } = {}) {
    this.emissiveMaterials.push({
      material,
      maxEmissive,
      alwaysOn,
      curfewOffStart,
      curfewOffEnd,
      wakeStart,
      wakeEnd
    });
  }

  registerInteriorZone(box3) {
    this.interiorZones.push(box3);
  }

  setTimeHours(h) {
    this.timeHours = ((h % 24) + 24) % 24;
  }

  getTimeLabel() {
    const totalMins = Math.floor(this.timeHours * 60);
    const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    let phase = 'Night';
    if (this.timeHours >= 5.2 && this.timeHours < 7.0) phase = 'Dawn';
    else if (this.timeHours >= 7.0 && this.timeHours < 11.5) phase = 'Morning';
    else if (this.timeHours >= 11.5 && this.timeHours < 15.5) phase = 'Midday';
    else if (this.timeHours >= 15.5 && this.timeHours < 18.2) phase = 'Golden Hour';
    else if (this.timeHours >= 18.2 && this.timeHours < 20.0) phase = 'Dusk';
    return { clock: `${hh}:${mm}`, phase };
  }

  update(dt, cameraPos) {
    this.elapsed += dt;
    this.skyUniforms.uTime.value = this.elapsed;

    if (!this.paused && this.cycleSpeed > 0) {
      const hoursPerSecond = (24 / WORLD_CONFIG.dayDurationSeconds) * this.cycleSpeed;
      this.timeHours = (this.timeHours + hoursPerSecond * dt) % 24;
    }

    let k0 = TIME_KEYFRAMES[0];
    let k1 = TIME_KEYFRAMES[TIME_KEYFRAMES.length - 1];
    for (let i = 0; i < TIME_KEYFRAMES.length - 1; i++) {
      if (this.timeHours >= TIME_KEYFRAMES[i].h && this.timeHours <= TIME_KEYFRAMES[i + 1].h) {
        k0 = TIME_KEYFRAMES[i];
        k1 = TIME_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.h - k0.h);
    const t = THREE.MathUtils.smoothstep((this.timeHours - k0.h) / span, 0, 1);

    // Smoothly detect if player is inside any building for dim, atmospheric interiors
    let targetIndoor = 0.0;
    for (const box of this.interiorZones) {
      if (box.containsPoint(cameraPos)) {
        targetIndoor = 1.0;
        break;
      }
    }
    this.indoorFactor = THREE.MathUtils.lerp(this.indoorFactor, targetIndoor, Math.min(1, dt * 6.0));

    lerpHexColor(this.skyUniforms.uZenithColor.value, k0.zenith, k1.zenith, t);
    lerpHexColor(this.skyUniforms.uHorizonColor.value, k0.horizon, k1.horizon, t);
    lerpHexColor(this.fog.color, k0.fog, k1.fog, t);

    // Subtle biome-driven atmospheric fog tint & visibility across the 40 km x 25 km frontier
    const mw = getMacroWorld();
    const bw = mw.getBiomeWeights(cameraPos.x, cameraPos.z);
    const dayWeight = THREE.MathUtils.clamp((this.timeHours > 5.8 && this.timeHours < 19.2) ? 1.0 : 0.25, 0, 1);
    if (bw.mesas > 0.15) {
      _cB.setHex(0xde9a6e); // Warm red-rock desert dust haze
      this.fog.color.lerp(_cB, bw.mesas * 0.34 * dayWeight);
      this.skyUniforms.uHorizonColor.value.lerp(_cB, bw.mesas * 0.24 * dayWeight);
    }
    if (bw.plains > 0.15) {
      _cB.setHex(0xe5cfa2); // Wide sunlit golden prairie haze
      this.fog.color.lerp(_cB, bw.plains * 0.22 * dayWeight);
    }
    if (bw.mountains > 0.15) {
      _cB.setHex(0xb8cde0); // Crisp cool alpine air
      this.fog.color.lerp(_cB, bw.mountains * 0.30 * dayWeight);
    }
    if (bw.forest > 0.15) {
      _cB.setHex(0xa8bfb0); // Cool misty pine-forest haze
      this.fog.color.lerp(_cB, bw.forest * 0.22 * dayWeight);
    }
    // Wider visibility on Great Plains & Mountains so distant mesas/peaks loom dramatically!
    const biomeFogScale =
      0.86 * bw.seaboard +
      0.84 * bw.borderlands +
      0.92 * bw.forest +
      0.66 * bw.plains +
      0.72 * bw.mesas +
      0.64 * bw.mountains;
    const baseFogDens = THREE.MathUtils.lerp(k0.fogDens, k1.fogDens, t) * biomeFogScale;
    const nextFogDens = baseFogDens * THREE.MathUtils.lerp(1.0, 0.42, this.indoorFactor);
    this.fog.density = Number.isFinite(nextFogDens) ? nextFogDens : 0.0025;

    // Dim unshadowed hemisphere ambient fill indoors so rooms are lit primarily by their own lanterns
    lerpHexColor(this.hemiLight.color, k0.hemiSky, k1.hemiSky, t);
    lerpHexColor(this.hemiLight.groundColor, k0.hemiGnd, k1.hemiGnd, t);
    const baseHemiInt = THREE.MathUtils.lerp(k0.hemiInt, k1.hemiInt, t);
    const nextHemiInt = baseHemiInt * THREE.MathUtils.lerp(1.0, 0.24, this.indoorFactor);
    this.hemiLight.intensity = Number.isFinite(nextHemiInt) ? nextHemiInt : 0.78;

    // Sun & Moon arc (independent directional lights that smoothly crossfade at dawn & dusk!)
    const sunAngle = ((this.timeHours - 6.0) / 24.0) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(sunAngle), Math.sin(sunAngle), 0.32).normalize();
    const moonDir = sunDir.clone().negate();

    this.skyUniforms.uSunDir.value.copy(sunDir);
    this.skyUniforms.uMoonDir.value.copy(moonDir);

    // Follow player smoothly (quantized to 1 shadow texel so shadow frustum never visibly jumps/bands)
    const texelSize = (this.shadowFrustumSize * 2) / this.shadowMapSize;
    const anchorX = Math.round(cameraPos.x / texelSize) * texelSize;
    const anchorZ = Math.round(cameraPos.z / texelSize) * texelSize;
    const teleported = Math.abs(anchorX - this._lastAnchorX) > 64 || Math.abs(anchorZ - this._lastAnchorZ) > 64;
    this._lastAnchorX = anchorX;
    this._lastAnchorZ = anchorZ;
    if (teleported) {
      this.indoorFactor = targetIndoor;
    }

    // Smooth elevation fade: sun fades out as it sets, moon fades in as it rises (no sudden snap!)
    const sunElevWeight = THREE.MathUtils.smoothstep(sunDir.y, -0.02, 0.16);
    const moonElevWeight = THREE.MathUtils.smoothstep(moonDir.y, -0.02, 0.18);

    // Keep shadow-casting elevation >= 0.22 to prevent grazing-angle shadow striping on hills at dawn/night
    const sunLightDir = new THREE.Vector3(sunDir.x, Math.max(sunDir.y, 0.22), sunDir.z).normalize();
    const anchorY = Math.round(cameraPos.y / 4) * 4;
    this.sunLight.target.position.set(anchorX, anchorY, anchorZ);
    this.sunLight.target.updateMatrixWorld(true);
    this.sunLight.position.set(
      anchorX + sunLightDir.x * 220,
      anchorY + sunLightDir.y * 220,
      anchorZ + sunLightDir.z * 220
    );
    this.sunLight.updateMatrixWorld(true);
    lerpHexColor(this.sunLight.color, k0.sun, k1.sun, t);
    const keySunInt = THREE.MathUtils.lerp(k0.sunInt, k1.sunInt, t);
    const nextSunInt = keySunInt * sunElevWeight;
    this.sunLight.intensity = Number.isFinite(nextSunInt) ? nextSunInt : 2.0;
    // Throttle sun shadow map updates (~20 Hz) and skip at deep night when sun is off; force refresh on frame 0 or teleport
    this.sunLight.shadow.autoUpdate = false;
    this._sunShadowFrame = this._sunShadowFrame ?? 0;
    if (this.sunLight.intensity > 0.02 && (teleported || (this._sunShadowFrame % 3) === 0)) {
      this.sunLight.shadow.needsUpdate = true;
    }
    this._sunShadowFrame++;

    const moonLightDir = new THREE.Vector3(moonDir.x, Math.max(moonDir.y, 0.26), moonDir.z).normalize();
    this.moonLight.target.position.set(anchorX, anchorY, anchorZ);
    this.moonLight.target.updateMatrixWorld(true);
    this.moonLight.position.set(
      anchorX + moonLightDir.x * 220,
      anchorY + moonLightDir.y * 220,
      anchorZ + moonLightDir.z * 220
    );
    this.moonLight.updateMatrixWorld(true);
    // Moon shadows are deliberately softer/weaker than sun shadows
    this.moonLight.intensity = 0.28 * moonElevWeight;

    this.skyUniforms.uSunColor.value.copy(this.sunLight.color);
    this.skyUniforms.uSunIntensity.value = sunElevWeight * Math.max(0, sunDir.y * 2.2 + 0.45);

    // Orient soft volumetric sunbeam shafts quantized to 96m world cells so they appear in every biome without sliding!
    const goldenWeight = sunElevWeight * THREE.MathUtils.clamp((0.72 - Math.abs(sunDir.y - 0.28)) * 1.6, 0, 1);
    this.shaftUniforms.uColor.value.copy(this.sunLight.color);
    this.shaftUniforms.uOpacity.value = goldenWeight * 0.09 * (1.0 - this.indoorFactor);
    this.sunShafts.visible = this.shaftUniforms.uOpacity.value > 0.004;
    if (this.sunShafts.visible) {
      this.sunShafts.position.set(
        Math.round(cameraPos.x / 96) * 96,
        anchorY - 6,
        Math.round(cameraPos.z / 96) * 96
      );
      const shaftQuat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        sunLightDir
      );
      for (const child of this.sunShafts.children) {
        child.quaternion.copy(shaftQuat);
      }
    }

    const lanternFactor = THREE.MathUtils.lerp(k0.lantern, k1.lantern, t);
    const nightFactor = THREE.MathUtils.clamp((lanternFactor - 0.25) / 0.75, 0, 1);
    this.skyUniforms.uNightFactor.value = nightFactor;
    this.stars.material.opacity = nightFactor * 0.88;
    this.stars.rotation.y = this.elapsed * 0.002;

    this.skyMesh.position.copy(cameraPos);
    this.stars.position.copy(cameraPos);

    this.dust.position.x = anchorX + Math.sin(this.elapsed * 0.14) * 2.5;
    this.dust.position.y = anchorY - 2;
    this.dust.position.z = anchorZ + Math.cos(this.elapsed * 0.11) * 2.5;
    this.dust.material.opacity = THREE.MathUtils.lerp(0.32, 0.08, nightFactor);

    // Update legacy direct local lights smoothly via intensity ONLY
    for (const entry of this.localLights) {
      const targetMult = entry.alwaysOn ? 1.0 : lanternFactor;
      if (targetMult <= 0.001) {
        entry.light.intensity = 0;
      } else {
        const flicker =
          1.0 +
          Math.sin(this.elapsed * entry.flickerSpeed + entry.phase) * entry.flickerAmp +
          Math.sin(this.elapsed * entry.flickerSpeed * 2.3 + entry.phase * 1.7) * (entry.flickerAmp * 0.45);
        entry.light.intensity = entry.baseIntensity * targetMult * flicker;
      }
    }

    // Update pooled virtual lights: assign closest active lights to the fixed GPU pools (zero shader stalls!)
    this._updateLightPool(this._lightPool, false, cameraPos, lanternFactor);
    this._updateLightPool(this._shadowLightPool, true, cameraPos, lanternFactor);

    for (const em of this.emissiveMaterials) {
      let mult = em.alwaysOn ? 1.0 : lanternFactor;
      if (!em.alwaysOn && em.curfewOffStart !== null && em.curfewOffEnd !== null) {
        // Continuous night timeline relative to 18:00 (0 = 18:00, 6 = 00:00, 12 = 06:00)
        const nightH = this.timeHours >= 12.0 ? this.timeHours - 18.0 : this.timeHours + 6.0;
        const offStart = em.curfewOffStart >= 12.0 ? em.curfewOffStart - 18.0 : em.curfewOffStart + 6.0;
        const offEnd = em.curfewOffEnd >= 12.0 ? em.curfewOffEnd - 18.0 : em.curfewOffEnd + 6.0;
        if (nightH > offStart) {
          const offFade = 1.0 - THREE.MathUtils.smoothstep(nightH, offStart, offEnd);
          let wakeFade = 0.0;
          if (em.wakeStart !== null && em.wakeEnd !== null) {
            const wStart = em.wakeStart >= 12.0 ? em.wakeStart - 18.0 : em.wakeStart + 6.0;
            const wEnd = em.wakeEnd >= 12.0 ? em.wakeEnd - 18.0 : em.wakeEnd + 6.0;
            wakeFade = THREE.MathUtils.smoothstep(nightH, wStart, wEnd);
          }
          mult *= Math.max(offFade, wakeFade);
        }
      }
      em.material.emissiveIntensity = em.maxEmissive * mult;
    }
  }

  _updateLightPool(pool, wantsShadow, cameraPos, lanternFactor) {
    const maxR = wantsShadow ? 24 : 108;
    const maxRangeSq = maxR * maxR;
    const isOutdoors = this.indoorFactor < 0.15;
    // Closed shops/offices turn off interior lights between 22:00 and 05:30
    const nightH = this.timeHours >= 12.0 ? this.timeHours - 18.0 : this.timeHours + 6.0;
    const shopCurfewMult =
      nightH > 3.5 && nightH < 11.8
        ? Math.max(1.0 - THREE.MathUtils.smoothstep(nightH, 3.8, 4.6), THREE.MathUtils.smoothstep(nightH, 11.0, 11.8))
        : 1.0;

    const candidates = [];

    for (let i = 0; i < this.virtualLights.length; i++) {
      const v = this.virtualLights[i];
      if (v.castShadow !== wantsShadow) continue;
      let mult = v.alwaysOn ? 1.0 : lanternFactor;
      if (v.nightCurfew) mult *= shopCurfewMult;
      if (mult <= 0.005) continue;

      if (v.dynamic || !v.posCached) {
        v.anchorObj.updateWorldMatrix(true, false);
        v.anchorObj.getWorldPosition(v.worldPos);
        if (!v.dynamic) v.posCached = true;
      }
      if (!Number.isFinite(v.worldPos.x) || !Number.isFinite(v.worldPos.y) || !Number.isFinite(v.worldPos.z)) {
        continue;
      }
      const distSq = v.worldPos.distanceToSquared(cameraPos);
      if (distSq > maxRangeSq) continue;
      // When outdoors, prioritize outdoor streetlamps/stables unless very close (< 18m)
      const score = isOutdoors && v.alwaysOn && distSq > 324 ? distSq * 2.4 : distSq;
      candidates.push({ v, distSq, score, mult });
    }

    if (candidates.length > pool.length) {
      candidates.sort((a, b) => a.score - b.score);
    }

    for (let i = 0; i < pool.length; i++) {
      const pl = pool[i];
      if (i < candidates.length) {
        const { v, distSq, mult } = candidates[i];
        const dist = Math.sqrt(distSq);
        const distFade = 1.0 - THREE.MathUtils.smoothstep(dist, maxR * 0.65, maxR);
        const flicker =
          1.0 +
          Math.sin(this.elapsed * v.flickerSpeed + v.phase) * v.flickerAmp +
          Math.sin(this.elapsed * v.flickerSpeed * 2.3 + v.phase * 1.7) * (v.flickerAmp * 0.45);
        pl.position.copy(v.worldPos);
        pl.color.copy(v.color);
        pl.distance = v.distance;
        if (wantsShadow) {
          // Only re-render the static interior 6-face cubemap ONCE when entering a new room!
          if (pl.userData.lastAnchor !== v) {
            pl.userData.lastAnchor = v;
            if (pl.shadow.camera.far !== v.distance) {
              pl.shadow.camera.far = Math.max(4, v.distance);
              pl.shadow.camera.updateProjectionMatrix();
            }
            pl.shadow.needsUpdate = true;
          }
        }
        pl.intensity = v.baseIntensity * mult * flicker * distFade;
      } else {
        pl.intensity = 0;
      }
    }
  }
}
