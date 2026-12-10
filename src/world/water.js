import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getMacroWorld } from './macroWorld.js';
import {
  EASTERN_WATERFALL,
  getCoastlineX,
  getEasternRiverCenterX,
  getTerrainHeight
} from './terrain.js';

// River-space UV shader: ripples, streaks & caustics travel strictly downhill along every bend (never sideways!)
// Per-vertex aFlowSpeed drives calm flat reaches vs. steep downhill whitewater rapids!
const WATER_VERTEX_SHADER = `
  attribute float aDepth;
  attribute vec2 aFlowDir;
  attribute vec2 aRiverUv;    // x: acrossMeters, y: alongMeters (strictly increasing downstream)
  attribute float aEdgeFade;  // 1.0 normally, feathered to 0.0 at lake mouths & river confluences
  attribute float aFlowSpeed; // Local slope-driven flow speed (calm ~0.7 -> steep rapids ~3.5)

  uniform float uTime;
  uniform float uWaveScale;
  uniform float uUseRiverUv;

  varying vec3 vWorldPos;
  varying float vDepth;
  varying vec2 vFlowDir;
  varying vec2 vRiverUv;
  varying float vEdgeFade;
  varying float vFlowSpeed;
  varying float vViewDist;

  void main() {
    vDepth = aDepth;
    vFlowDir = aFlowDir;
    vRiverUv = aRiverUv;
    vEdgeFade = aEdgeFade;
    vFlowSpeed = aFlowSpeed;

    vec3 pos = position;

    float shoreMask = smoothstep(0.04, 0.45, aDepth) * aEdgeFade;
    float speedAmp = clamp(0.55 + aFlowSpeed * 0.40, 0.45, 1.85) * uWaveScale;
    // Constant temporal scroll rate (zero phase-shearing seams when aFlowSpeed varies along a river!)
    float drift = uTime * 1.45;
    vec4 wp0 = modelMatrix * vec4(pos, 1.0);
    vec2 waveCoord = mix(wp0.xz, aRiverUv, uUseRiverUv);
    float wave = sin(waveCoord.y * 0.48 - drift * 1.15 + waveCoord.x * 0.22) * 0.024
               + cos(waveCoord.y * 1.35 - drift * 1.65 - waveCoord.x * 0.55) * 0.008;
    pos.y += wave * shoreMask * speedAmp;

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;

    vec4 mvPos = viewMatrix * worldPos;
    vViewDist = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATER_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uMurkiness;
  uniform vec3 uWaterColor;
  uniform vec3 uShallowColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uMoonDir;
  uniform float uNightFactor;
  uniform vec3 uAmbientLight;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uLanternPos0;
  uniform vec3 uLanternPos1;
  uniform float uLanternFactor;
  uniform float uIsOcean;
  uniform float uUseRiverUv;

  varying vec3 vWorldPos;
  varying float vDepth;
  varying vec2 vFlowDir;
  varying vec2 vRiverUv;
  varying float vEdgeFade;
  varying float vFlowSpeed;
  varying float vViewDist;

  vec3 waveLayer(vec2 p, vec2 dir, float freq, float phaseOffset, float amp) {
    float phase = dot(p, dir) * freq - phaseOffset;
    float h = sin(phase) * amp;
    float d = cos(phase) * freq * amp;
    return vec3(h, d * dir.x, d * dir.y);
  }

  // Computes true downstream-aligned wave normal with ZERO phase-shearing seams when flow speed changes!
  vec3 computeWaterNormal(vec2 worldXZ, vec2 riverUv, vec2 flow, vec2 perp, float depth, float absSpeed) {
    // Use constant temporal rates so wave phases stay 100% C-infinity smooth; blend calm vs rapid amplitude via absSpeed!
    float rapidMix = smoothstep(0.85, 2.4, absSpeed);
    float slowPhase = uTime * 1.15;
    float fastPhase = uTime * 2.75;
    float breezePhase = uTime * 0.42;

    if (uUseRiverUv > 0.5) {
      vec2 p = riverUv;
      float ampBoost = mix(0.75, 1.75, rapidMix);
      vec2 d1 = normalize(vec2( 0.22, 0.97));
      vec2 d2 = normalize(vec2(-0.26, 0.96));
      vec2 d3 = normalize(vec2( 0.36, 0.93));
      vec2 d4 = normalize(vec2(-0.34, 0.94));

      // Smoothly crossfade calm broad swells with high-energy whitewater rapids ripples
      vec3 wCalm = vec3(0.0);
      wCalm += waveLayer(p, d1, 0.85, slowPhase * 1.35 + breezePhase * 0.3, 0.018);
      wCalm += waveLayer(p, d2, 1.30, slowPhase * 1.75 - breezePhase * 0.25, 0.014);

      vec3 wRapid = vec3(0.0);
      wRapid += waveLayer(p, d1, 1.15, fastPhase * 1.45, 0.026);
      wRapid += waveLayer(p, d2, 1.85, fastPhase * 1.95, 0.020);
      wRapid += waveLayer(p, d3, 3.10, fastPhase * 2.55, 0.012);
      wRapid += waveLayer(p, d4, 4.80, fastPhase * 3.15, 0.007);

      vec3 w = mix(wCalm, wRapid, rapidMix) * ampBoost;
      vec2 worldGrad = perp * w.y + flow * w.z;
      return normalize(vec3(-worldGrad.x, 1.0, -worldGrad.y));
    }

    float fScale = mix(0.85, 0.36, uIsOcean);
    float aScale = mix(0.85, 1.55, uIsOcean);
    vec2 d1 = normalize(flow + perp * 0.38);
    vec2 d2 = normalize(flow - perp * 0.44);
    vec2 d3 = normalize(flow * 0.72 + perp * 0.68);
    vec2 d4 = normalize(flow * 0.72 - perp * 0.68);

    vec3 w = vec3(0.0);
    w += waveLayer(worldXZ, d1, 1.15 * fScale, slowPhase * 1.15 + breezePhase * 0.5, 0.020 * aScale);
    w += waveLayer(worldXZ, d2, 1.65 * fScale, slowPhase * 1.55 - breezePhase * 0.4, 0.016 * aScale);
    w += waveLayer(worldXZ, d3, 3.35 * fScale, slowPhase * 1.95 + breezePhase * 0.7, 0.008 * aScale);
    w += waveLayer(worldXZ, d4, 5.10 * fScale, slowPhase * 2.45 - breezePhase * 0.6, 0.005 * aScale);
    return normalize(vec3(-w.y, 1.0, -w.z));
  }

  vec3 sampleSkyReflection(vec3 dir) {
    float h = clamp(dir.y, 0.0, 1.0);
    float grad = pow(h, 0.52);
    vec3 sky = mix(uHorizonColor, uZenithColor, grad);
    float horizonBand = exp(-abs(dir.y) * 9.0);
    sky = mix(sky, uHorizonColor * 1.12, horizonBand * 0.38);
    return sky;
  }

  float lanternGlint(vec3 lanternPos, vec3 worldPos, vec3 N, vec3 V) {
    vec3 toLight = lanternPos - worldPos;
    float dist = length(toLight);
    if (dist > 32.0) return 0.0;
    vec3 L = toLight / dist;
    float atten = 1.0 / (1.0 + 0.07 * dist + 0.03 * dist * dist);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 54.0) * 1.6 + pow(max(dot(N, H), 0.0), 10.0) * 0.25;
    return spec * atten;
  }

  void main() {
    // Ocean water (-1.65) completely hides any river water dipping below sea level (-1.655)
    if (uIsOcean < 0.5 && vWorldPos.y < -1.655) discard;

    // Smooth horizon fade inside loaded terrain radius (1152m) so far rivers never float past terrain chunks!
    float distFade = uIsOcean > 0.5
      ? (1.0 - smoothstep(1050.0, 1420.0, vViewDist))
      : (1.0 - smoothstep(780.0, 1020.0, vViewDist));
    float edgeFade = smoothstep(0.0, 0.08, vDepth) * vEdgeFade * distFade;
    if (edgeFade < 0.004) discard;

    float absSpeed = max(vFlowSpeed, 0.0);
    vec2 flow = normalize(vFlowDir);
    vec2 perp = vec2(-flow.y, flow.x);
    vec3 N = computeWaterNormal(vWorldPos.xz, vRiverUv, flow, perp, vDepth, absSpeed);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);

    float NdotV = max(dot(N, V), 0.0);
    float fresnel = clamp(0.035 + 0.965 * pow(1.0 - NdotV, 5.0), 0.0, 0.88);

    float distClarity = smoothstep(3.0, mix(28.0, 65.0, uIsOcean), vViewDist);
    float speedTurbidity = smoothstep(1.2, 3.0, absSpeed) * 0.36;
    float cloudiness = clamp(uMurkiness + speedTurbidity, 0.0, 1.0);

    // Rich depth gradient: shallow translucent shoreline -> deep slate/teal river & lake cores (up to 6m!)
    float depthT = smoothstep(0.08, mix(3.4, 3.8, uIsOcean), vDepth);
    vec3 clearBody = mix(uShallowColor, uWaterColor, depthT);
    vec3 murkyTint = vec3(0.34, 0.30, 0.21);
    vec3 baseWater = mix(clearBody, murkyTint, uMurkiness * 0.52) * uAmbientLight;

    // Downstream-advected sunlit caustics (constant scroll phase -> zero seam lines!)
    float along = uUseRiverUv > 0.5 ? vRiverUv.y : dot(vWorldPos.xz, flow);
    float across = uUseRiverUv > 0.5 ? vRiverUv.x : dot(vWorldPos.xz, perp);
    float causticAdvect = uTime * 2.1;
    float causticWave = sin(along * 2.4 - causticAdvect + across * 1.6)
                      * cos(along * 1.9 - causticAdvect * 0.85 - across * 2.2);
    float shallowMask = (1.0 - depthT) * smoothstep(0.04, 0.22, vDepth);
    float nearBoost = mix(1.30, 0.45, distClarity);
    float causticClarity = 1.0 - cloudiness * 0.85;
    baseWater += uSunColor * max(causticWave, 0.0) * shallowMask * nearBoost * causticClarity * 0.14 * clamp(uSunIntensity, 0.0, 1.2);

    vec3 R = reflect(-V, N);
    vec3 skyRefl = sampleSkyReflection(R);
    vec3 col = mix(baseWater, skyRefl, fresnel * mix(0.62, 0.76, uIsOcean));

    // Current streaks & frothy whitewater rapids (smooth amplitude blend via absSpeed, constant phase -> ZERO seams!)
    float flowMask = smoothstep(0.15, 0.55, absSpeed) * smoothstep(0.10, 0.45, vDepth);
    float streakScale = mix(0.75, 0.28, uIsOcean);
    float s1 = sin(across * 1.9 * streakScale + sin(along * 0.25 * streakScale - uTime * 1.8) * 1.4)
             * sin(along * 0.38 * streakScale - uTime * 3.1 + across * 0.4 * streakScale);
    float s2 = sin(across * 3.4 * streakScale - sin(along * 0.40 * streakScale - uTime * 2.2) * 1.2)
             * sin(along * 0.62 * streakScale - uTime * 4.2 - across * 0.3 * streakScale);
    float rapidsThreshold = mix(0.60, 0.34, smoothstep(1.25, 2.5, absSpeed));
    float streak = smoothstep(rapidsThreshold, 0.92, 0.5 + 0.30 * s1 + 0.24 * s2)
                 * flowMask * clamp(absSpeed * 0.40, 0.0, 0.85);
    vec3 streakColor = mix(vec3(0.88, 0.93, 0.95), uHorizonColor, 0.24) * clamp(uAmbientLight * 1.24, vec3(0.18), vec3(1.15));
    col = mix(col, streakColor, streak * mix(0.34, 0.18, uIsOcean));

    // Shoreline & seawall lapping foam (constant phase -> ZERO seams!)
    float foamScroll = uTime * 2.0;
    float foamNoise = 0.5 + 0.5 * sin(along * 1.4 - foamScroll + sin(across * 1.8) * 1.2);
    float shoreBand = (1.0 - smoothstep(0.05, mix(0.32, 0.95, uIsOcean), vDepth)) * smoothstep(0.0, 0.05, vDepth);
    float foam = shoreBand * smoothstep(0.30, 0.75, foamNoise);
    float foamOpacity = mix(0.32, 0.68, clamp(absSpeed * 0.42, 0.0, 1.0));
    vec3 foamColor = mix(vec3(0.90, 0.94, 0.96), uHorizonColor, 0.25) * clamp(uAmbientLight * 1.25, vec3(0.18), vec3(1.15));
    col = mix(col, foamColor, foam * foamOpacity);

    // Sun specular path
    vec3 sDir = normalize(uSunDir);
    if (sDir.y > -0.04) {
      vec3 Hsun = normalize(sDir + V);
      float ndh = max(dot(N, Hsun), 0.0);
      float sunSpec = pow(ndh, 160.0) * 1.55 + pow(ndh, 26.0) * 0.18;
      float sunElev = smoothstep(-0.04, 0.15, sDir.y);
      col += uSunColor * sunSpec * clamp(uSunIntensity, 0.0, 1.3) * sunElev;
    }

    // Moon specular shimmer
    vec3 mDir = normalize(uMoonDir);
    if (mDir.y > 0.0 && uNightFactor > 0.01) {
      vec3 Hmoon = normalize(mDir + V);
      float moonSpec = pow(max(dot(N, Hmoon), 0.0), 84.0) * 0.42 * uNightFactor;
      col += vec3(0.76, 0.86, 1.0) * moonSpec;
    }

    if (uLanternFactor > 0.01) {
      float lGlow = lanternGlint(uLanternPos0, vWorldPos, N, V)
                  + lanternGlint(uLanternPos1, vWorldPos, N, V);
      col += vec3(1.0, 0.62, 0.26) * lGlow * uLanternFactor * 0.85;
    }

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float nearClear = mix(0.12, 0.54, depthT);
    float nearMurky = mix(0.56, 0.92, depthT);
    float nearAlpha = mix(nearClear, nearMurky, cloudiness);

    float farClear = mix(0.52, 0.92, depthT);
    float farMurky = mix(0.84, 0.97, depthT);
    float farAlpha = mix(farClear, farMurky, cloudiness);

    float baseAlpha = mix(nearAlpha, farAlpha, distClarity);
    float alpha = clamp((baseAlpha + fresnel * 0.34 + foam * 0.24 + streak * 0.16) * edgeFade, 0.0, mix(0.96, 0.98, uIsOcean));

    gl_FragColor = vec4(col, alpha);
  }
`;

const WATERFALL_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vViewDist;

  uniform float uTime;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float fallMask = sin(uv.y * 3.14159);
    float ripple = sin(uv.y * 14.0 - uTime * 9.5 + uv.x * 11.0) * 0.11
                 + cos(uv.y * 23.0 - uTime * 13.0 - uv.x * 17.0) * 0.05;
    pos += normal * ripple * fallMask;

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    vec4 mvPos = viewMatrix * worldPos;
    vViewDist = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATERFALL_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uWaterColor;
  uniform vec3 uShallowColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uAmbientLight;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vViewDist;

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    float sideFade = smoothstep(0.0, 0.10, u) * (1.0 - smoothstep(0.90, 1.0, u));
    if (sideFade < 0.01) discard;

    float t1 = uTime * 2.6;
    float t2 = uTime * 3.8;
    float s1 = 0.5 + 0.5 * sin(u * 26.0 + sin(v * 7.0 - t1 * 1.4) * 1.6) * sin(v * 11.0 - t1 * 2.2);
    float s2 = 0.5 + 0.5 * sin(u * 44.0 - sin(v * 10.0 - t2 * 1.1) * 1.3) * sin(v * 18.0 - t2 * 2.6 + u * 5.0);
    float s3 = 0.5 + 0.5 * sin(u * 68.0 + v * 28.0 - uTime * 9.0);

    float streaks = smoothstep(0.32, 0.88, s1 * 0.52 + s2 * 0.34 + s3 * 0.14);

    float lipFoam = (1.0 - smoothstep(0.0, 0.16, v)) * (0.55 + 0.45 * s2);
    float baseFoam = smoothstep(0.72, 1.0, v) * (0.65 + 0.35 * s1);
    float edgeSpray = (1.0 - smoothstep(0.08, 0.24, min(u, 1.0 - u))) * 0.45;
    float foam = clamp(streaks * 0.72 + lipFoam * 0.78 + baseFoam * 0.92 + edgeSpray, 0.0, 1.0);

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    vec3 coreColor = mix(uWaterColor, uShallowColor, 0.58 + 0.28 * v) * uAmbientLight;
    vec3 foamColor = mix(vec3(0.92, 0.96, 0.98), uHorizonColor, 0.22) * clamp(uAmbientLight * 1.28, vec3(0.22), vec3(1.18));
    vec3 col = mix(coreColor, foamColor, foam);

    vec3 sDir = normalize(uSunDir);
    if (sDir.y > -0.04) {
      vec3 H = normalize(sDir + V);
      float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.65 * clamp(uSunIntensity, 0.0, 1.2);
      col += uSunColor * spec * (0.4 + 0.6 * foam);
    }
    col = mix(col, uHorizonColor, fresnel * 0.24);

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float topFade = smoothstep(0.0, 0.04, v);
    float alpha = clamp((0.56 + foam * 0.40) * sideFade * topFade, 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

const WATERFALL_FOAM_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uHorizonColor;
  uniform vec3 uAmbientLight;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying float vViewDist;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    float ring1 = 0.5 + 0.5 * sin(r * 16.0 - uTime * 5.2 + sin(ang * 5.0) * 1.1);
    float ring2 = 0.5 + 0.5 * sin(r * 25.0 - uTime * 7.4 - cos(ang * 7.0) * 0.9);
    float radialFade = (1.0 - smoothstep(0.18, 1.0, r));
    float core = 1.0 - smoothstep(0.0, 0.42, r);
    float foam = clamp(core * 0.85 + (ring1 * 0.55 + ring2 * 0.45) * radialFade * 0.85, 0.0, 1.0);

    vec3 col = mix(vec3(0.92, 0.96, 0.98), uHorizonColor, 0.22) * clamp(uAmbientLight * 1.25, vec3(0.22), vec3(1.18));
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float alpha = smoothstep(0.12, 0.72, foam) * radialFade * 0.84;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const WATERFALL_FOAM_VERTEX_SHADER = `
  varying vec2 vUv;
  varying float vViewDist;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    vViewDist = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATERFALL_MIST_VERTEX_SHADER = `
  attribute vec3 aBasePos;
  attribute vec4 aAnim;
  attribute vec2 aExtra;

  uniform float uTime;

  varying float vFade;
  varying float vViewDist;

  void main() {
    float t = fract(uTime * aAnim.y + aAnim.x);
    float ease = t * (2.0 - t);
    float fade = sin(t * 3.14159265);
    vFade = fade;

    float sc = aExtra.x * (0.45 + t * 1.95) * max(0.05, fade);
    vec3 localPos = position * vec3(sc * 1.35, sc * 0.85, sc * 1.25);

    vec3 center = aBasePos + vec3(
      sin(uTime * 0.9 + aExtra.y) * 0.75 * t,
      aAnim.z * ease,
      aAnim.w * t
    );

    vec4 worldPos = modelMatrix * vec4(center + localPos, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    vViewDist = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WATERFALL_MIST_FRAGMENT_SHADER = `
  uniform vec3 uAmbientLight;
  uniform vec3 uHorizonColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying float vFade;
  varying float vViewDist;

  void main() {
    vec3 col = mix(vec3(0.92, 0.96, 0.98), uHorizonColor, 0.22) * clamp(uAmbientLight * 1.22, vec3(0.20), vec3(1.16));
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    float alpha = 0.24 * vFade * (1.0 - fogFactor * 0.75);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function createWaterUniforms({
  speed,
  murkiness,
  waterColor,
  shallowColor,
  waveScale,
  isOcean,
  useRiverUv = false,
  lantern0,
  lantern1
}) {
  return {
    uTime: { value: 0 },
    uFlowSpeed: { value: speed },
    uMurkiness: { value: THREE.MathUtils.clamp(murkiness, 0, 1) },
    uWaveScale: { value: waveScale },
    uIsOcean: { value: isOcean ? 1.0 : 0.0 },
    uUseRiverUv: { value: useRiverUv ? 1.0 : 0.0 },
    uWaterColor: { value: new THREE.Color(waterColor) },
    uShallowColor: { value: new THREE.Color(shallowColor) },
    uZenithColor: { value: new THREE.Color() },
    uHorizonColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.3) },
    uSunColor: { value: new THREE.Color(0xffe0b2) },
    uSunIntensity: { value: 1.0 },
    uMoonDir: { value: new THREE.Vector3(-0.5, 0.5, -0.3) },
    uNightFactor: { value: 0.0 },
    uAmbientLight: { value: new THREE.Color(0.8, 0.8, 0.8) },
    uFogColor: { value: new THREE.Color(0xe0c7a4) },
    uFogDensity: { value: 0.0031 },
    uLanternPos0: { value: lantern0.clone() },
    uLanternPos1: { value: lantern1.clone() },
    uLanternFactor: { value: 0.0 }
  };
}

function buildWaterfallFeature(scene, {
  x,
  z,
  upperY,
  lowerY,
  lipHalfWidth = 7.2,
  forwardThrow = 5.2,
  yaw = 0,
  centerXFn = null,
  maxDist = 650
}) {
  const drop = Math.max(3.5, upperY - lowerY);
  const halfW = lipHalfWidth + 0.5;
  const dirX = Math.sin(yaw);
  const dirZ = Math.cos(yaw);
  const perpX = Math.cos(yaw);
  const perpZ = -Math.sin(yaw);

  const segU = 22;
  const segV = 18;
  const curtainGeo = new THREE.BufferGeometry();
  const positions = new Float32Array((segU + 1) * (segV + 1) * 3);
  const uvs = new Float32Array((segU + 1) * (segV + 1) * 2);
  const indices = [];

  let ptr = 0;
  let uvPtr = 0;
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    // Overlap 1.8m upstream into the lip & 1.8m downstream into the plunge pool so top & bottom connect with ZERO seam!
    const fDist = THREE.MathUtils.lerp(-1.8, forwardThrow + 1.8, Math.pow(v, 0.82));
    const y = THREE.MathUtils.lerp(upperY + 0.08, lowerY - 0.55, v * v);
    const spread = 1.0 + v * 0.08;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const uSigned = u * 2.0 - 1.0;
      const archBow = (1.0 - uSigned * uSigned) * 0.85 * Math.sin(v * Math.PI);
      const along = fDist + archBow;
      const across = uSigned * halfW * spread;

      const baseX = centerXFn ? centerXFn(z + along) : x + dirX * along;
      const baseZ = centerXFn ? z + along : z + dirZ * along;
      positions[ptr++] = baseX + perpX * across - x;
      positions[ptr++] = y;
      positions[ptr++] = baseZ + perpZ * across - z;
      uvs[uvPtr++] = u;
      uvs[uvPtr++] = v;
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  curtainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  curtainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  curtainGeo.setIndex(indices);
  curtainGeo.computeVertexNormals();

  const curtainUniforms = createWaterUniforms({
    speed: 2.2,
    murkiness: 0.1,
    waterColor: WORLD_CONFIG.palette.water,
    shallowColor: 0x6ba6a2,
    waveScale: 1.0,
    isOcean: false,
    lantern0: new THREE.Vector3(0, -999, 0),
    lantern1: new THREE.Vector3(0, -999, 0)
  });

  const curtainMat = new THREE.ShaderMaterial({
    vertexShader: WATERFALL_VERTEX_SHADER,
    fragmentShader: WATERFALL_FRAGMENT_SHADER,
    uniforms: curtainUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const curtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
  curtainMesh.position.set(x, 0, z);
  curtainMesh.renderOrder = 2;
  scene.add(curtainMesh);

  const impactX = centerXFn ? centerXFn(z + forwardThrow) : x + dirX * forwardThrow;
  const impactZ = z + dirZ * forwardThrow;
  const foamGeo = new THREE.PlaneGeometry(halfW * 2.6, Math.min(18, 7.5 + drop * 0.25), 1, 1);
  foamGeo.rotateX(-Math.PI / 2);
  const foamUniforms = createWaterUniforms({
    speed: 1.5,
    murkiness: 0.1,
    waterColor: WORLD_CONFIG.palette.water,
    shallowColor: 0x6ba6a2,
    waveScale: 1.0,
    isOcean: false,
    lantern0: new THREE.Vector3(0, -999, 0),
    lantern1: new THREE.Vector3(0, -999, 0)
  });
  const foamMat = new THREE.ShaderMaterial({
    vertexShader: WATERFALL_FOAM_VERTEX_SHADER,
    fragmentShader: WATERFALL_FOAM_FRAGMENT_SHADER,
    uniforms: foamUniforms,
    transparent: true,
    depthWrite: false
  });
  const foamMesh = new THREE.Mesh(foamGeo, foamMat);
  foamMesh.position.set(impactX, lowerY + 0.08, impactZ);
  foamMesh.rotation.y = yaw;
  foamMesh.renderOrder = 2;
  scene.add(foamMesh);

  const puffCount = 12;
  const baseMistGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const mistGeo = new THREE.InstancedBufferGeometry();
  mistGeo.index = baseMistGeo.index;
  mistGeo.attributes.position = baseMistGeo.attributes.position;

  const aBasePos = new Float32Array(puffCount * 3);
  const aAnim = new Float32Array(puffCount * 4);
  const aExtra = new Float32Array(puffCount * 2);

  for (let i = 0; i < puffCount; i++) {
    const u = ((i + 0.5) / puffCount) * 2.0 - 1.0;
    const across = u * (halfW * 0.9);
    aBasePos[i * 3] = perpX * across;
    aBasePos[i * 3 + 1] = lowerY + 0.4;
    aBasePos[i * 3 + 2] = perpZ * across;

    aAnim[i * 4] = (i * 0.37) % 1.0;
    aAnim[i * 4 + 1] = 0.22 + (i % 4) * 0.035;
    aAnim[i * 4 + 2] = 3.2 + Math.min(5.0, drop * 0.14) + (i % 3) * 0.9;
    aAnim[i * 4 + 3] = 2.0 + (i % 3) * 0.6;

    aExtra[i * 2] = 1.05 + Math.min(1.6, drop * 0.03) + (i % 3) * 0.35;
    aExtra[i * 2 + 1] = i;
  }

  mistGeo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(aBasePos, 3));
  mistGeo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(aAnim, 4));
  mistGeo.setAttribute('aExtra', new THREE.InstancedBufferAttribute(aExtra, 2));
  mistGeo.instanceCount = puffCount;

  const mistUniforms = createWaterUniforms({
    speed: 1.0,
    murkiness: 0.0,
    waterColor: WORLD_CONFIG.palette.water,
    shallowColor: 0x6ba6a2,
    waveScale: 1.0,
    isOcean: false,
    lantern0: new THREE.Vector3(0, -999, 0),
    lantern1: new THREE.Vector3(0, -999, 0)
  });

  const mistMat = new THREE.ShaderMaterial({
    vertexShader: WATERFALL_MIST_VERTEX_SHADER,
    fragmentShader: WATERFALL_MIST_FRAGMENT_SHADER,
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false
  });

  const mistMesh = new THREE.Mesh(mistGeo, mistMat);
  mistMesh.position.set(impactX, 0, impactZ);
  mistMesh.frustumCulled = false;
  mistMesh.renderOrder = 3;
  scene.add(mistMesh);

  return {
    centerX: impactX,
    centerZ: impactZ,
    maxDistSq: maxDist * maxDist,
    curtain: { mesh: curtainMesh, uniforms: curtainUniforms },
    foam: { mesh: foamMesh, uniforms: foamUniforms },
    mist: { mesh: mistMesh, uniforms: mistUniforms }
  };
}

function buildDynamicAtlanticOcean(scene) {
  const oceanY = -1.65;
  const widthX = 1800;
  const lengthZ = 2400;
  const geo = new THREE.PlaneGeometry(widthX, lengthZ, 64, 72);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const depths = new Float32Array(pos.count);
  const flowDirs = new Float32Array(pos.count * 2);
  const riverUvs = new Float32Array(pos.count * 2);
  const edgeFades = new Float32Array(pos.count);
  const flowSpeeds = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    flowDirs[i * 2] = -0.88;
    flowDirs[i * 2 + 1] = 0.47;
    edgeFades[i] = 1.0;
    flowSpeeds[i] = 0.72;
  }

  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
  geo.setAttribute('aFlowDir', new THREE.BufferAttribute(flowDirs, 2));
  geo.setAttribute('aRiverUv', new THREE.BufferAttribute(riverUvs, 2));
  geo.setAttribute('aEdgeFade', new THREE.BufferAttribute(edgeFades, 1));
  geo.setAttribute('aFlowSpeed', new THREE.BufferAttribute(flowSpeeds, 1));

  const uniforms = createWaterUniforms({
    speed: 0.72,
    murkiness: 0.28,
    waterColor: WORLD_CONFIG.palette.oceanDeep,
    shallowColor: WORLD_CONFIG.palette.oceanShallow,
    waveScale: 2.1,
    isOcean: true,
    useRiverUv: false,
    lantern0: new THREE.Vector3(328, 2.2, 0),
    lantern1: new THREE.Vector3(328, 2.2, -34)
  });

  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  scene.add(mesh);

  let lastAnchorZ = NaN;

  function recenter(playerZ) {
    const anchorZ = Math.round(playerZ / 256) * 256;
    if (anchorZ === lastAnchorZ) return;
    lastAnchorZ = anchorZ;

    const coastCenter = getCoastlineX(anchorZ);
    const anchorX = coastCenter + widthX * 0.5 - 380;
    mesh.position.set(anchorX, oceanY, anchorZ);

    const depthAttr = geo.attributes.aDepth;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + anchorX;
      const wz = pos.getZ(i) + anchorZ;
      const cX = getCoastlineX(wz);
      if (wx < cX - 24) {
        depthAttr.setX(i, -2.0);
      } else if (wx <= cX + 80) {
        depthAttr.setX(i, oceanY - getTerrainHeight(wx, wz));
      } else {
        depthAttr.setX(i, Math.max(0.4, (wx - cX) * 0.18 + 2.4));
      }
    }
    depthAttr.needsUpdate = true;
  }

  recenter(0);

  return { mesh, uniforms, oceanY, recenter };
}

function buildMacroLakes(scene, sharedWaterMatFactory) {
  const mw = getMacroWorld();
  const entries = [];

  for (const lake of mw.lakes) {
    const w = lake.rx * 2.7;
    const d = lake.rz * 2.7;
    const geo = new THREE.PlaneGeometry(w, d, 46, 46);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const depths = new Float32Array(pos.count);
    const flowDirs = new Float32Array(pos.count * 2);
    const riverUvs = new Float32Array(pos.count * 2);
    const edgeFades = new Float32Array(pos.count);
    const flowSpeeds = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = lake.cx + lx;
      const wz = lake.cz + lz;
      const lf = mw.getLakeFactor(wx, wz, lake);
      depths[i] = lf.normDist <= 1.08 ? lake.waterY - getTerrainHeight(wx, wz) : -1.0;
      flowDirs[i * 2] = 0.7;
      flowDirs[i * 2 + 1] = 0.7;
      edgeFades[i] = 1.0;
      flowSpeeds[i] = 0.25;
    }

    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
    geo.setAttribute('aFlowDir', new THREE.BufferAttribute(flowDirs, 2));
    geo.setAttribute('aRiverUv', new THREE.BufferAttribute(riverUvs, 2));
    geo.setAttribute('aEdgeFade', new THREE.BufferAttribute(edgeFades, 1));
    geo.setAttribute('aFlowSpeed', new THREE.BufferAttribute(flowSpeeds, 1));
    geo.computeVertexNormals();

    const isEmerald = lake.id === 'emerald_pool';
    const isAlpine = lake.id === 'silver_tarn';
    const matObj = sharedWaterMatFactory({
      speed: 0.25,
      murkiness: isEmerald || isAlpine ? 0.06 : 0.14,
      waterColor: isEmerald ? 0x1c786e : isAlpine ? 0x265e7e : 0x2f687a,
      shallowColor: isEmerald ? 0x45b89e : 0x529292,
      waveScale: 0.65,
      useRiverUv: false
    });

    const mesh = new THREE.Mesh(geo, matObj.mat);
    mesh.position.set(lake.cx, lake.waterY, lake.cz);
    mesh.renderOrder = 1;
    mesh.visible = false;
    scene.add(mesh);

    const cullDist = Math.max(lake.rx, lake.rz) + 980;
    entries.push({
      mesh,
      uniforms: matObj.uniforms,
      centerX: lake.cx,
      centerZ: lake.cz,
      maxDistSq: cullDist * cullDist
    });
  }

  return entries;
}

/**
 * Builds unified, river-space-UV 3D water ribbons across ALL 6 rivers (including Port Merrick's continuous Eastern River!):
 * - Clips rivers cleanly at lake edges (feathers out at lake shore, ZERO river mesh rendered across lakes!)
 * - Feathers tributary confluences seamlessly into their parent river at exact matching waterY!
 * - Uses per-river color, murkiness, speed & variable width/depth!
 */
function buildUnifiedRiverSegments(scene, sharedWaterMatFactory) {
  const mw = getMacroWorld();
  const segments = [];
  const uniformList = [];

  const PTS_PER_CHUNK = 14;
  const CROSS_SEGS = 10;

  for (const river of mw.rivers) {
    const pts = river.points;
    const isPortEastern = river.id === 'eastern_river';
    const bx = getEasternRiverCenterX(0);

    const matObj = sharedWaterMatFactory({
      speed: river.baseSpeed || 1.35,
      murkiness: river.murkiness ?? 0.16,
      waterColor: river.waterColor || WORLD_CONFIG.palette.water,
      shallowColor: river.shallowColor || 0x52827e,
      waveScale: river.baseSpeed > 2.0 ? 1.15 : 0.85,
      useRiverUv: true,
      lantern0: isPortEastern ? new THREE.Vector3(bx - 12, 2.0, -3.6) : new THREE.Vector3(0, -999, 0),
      lantern1: isPortEastern ? new THREE.Vector3(bx + 12, 2.0, 3.6) : new THREE.Vector3(0, -999, 0)
    });
    uniformList.push(matObj.uniforms);

    // Split the river cleanly at lakes AND at every vertical waterfall cliff break (upperY -> lowerY)!
    const runs = [];
    let currentRun = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.inLake) {
        if (currentRun.length >= 2) {
          currentRun.push({ ...p, _mouthFade: 0.0 });
          runs.push(currentRun);
        }
        currentRun = [];
      } else {
        if (currentRun.length === 0 && i > 0 && pts[i - 1].inLake) {
          currentRun.push({ ...pts[i - 1], _mouthFade: 0.0 });
        }
        currentRun.push({ ...p, _mouthFade: 1.0 });
        // Clean cliff split right at waterfall lip: upper river ends at upperY, next run begins at plunge lowerY!
        if (p.waterfallBreak) {
          if (currentRun.length >= 2) runs.push(currentRun);
          currentRun = [];
        }
      }
    }
    if (currentRun.length >= 2) runs.push(currentRun);

    // Build chunked ribbon meshes along each dry-land run
    for (const run of runs) {
      for (let start = 0; start < run.length - 1; start += PTS_PER_CHUNK - 1) {
        const end = Math.min(run.length - 1, start + PTS_PER_CHUNK - 1);
        const slice = run.slice(start, end + 1);
        if (slice.length < 2) continue;

        const midPt = slice[Math.floor(slice.length * 0.5)];
        const cx = midPt.x;
        const cz = midPt.z;
        const rows = slice.length;
        const cols = CROSS_SEGS + 1;

        const positions = new Float32Array(rows * cols * 3);
        const depths = new Float32Array(rows * cols);
        const flowDirs = new Float32Array(rows * cols * 2);
        const riverUvs = new Float32Array(rows * cols * 2);
        const edgeFades = new Float32Array(rows * cols);
        const flowSpeeds = new Float32Array(rows * cols);
        const indices = [];

        for (let r = 0; r < rows; r++) {
          const curr = slice[r];
          const prev = slice[Math.max(0, r - 1)];
          const next = slice[Math.min(rows - 1, r + 1)];
          let tx = next.x - prev.x;
          let tz = next.z - prev.z;
          const tLen = Math.hypot(tx, tz) || 1.0;
          tx /= tLen;
          tz /= tLen;
          const px = -tz;
          const pz = tx;

          const hw = curr.halfWidth + 4.5;
          const rowFade = (curr._mouthFade ?? 1.0) * (curr.confluenceFade ?? 1.0);
          const rowSpeed = curr.speed ?? river.baseSpeed ?? 1.1;

          for (let c = 0; c < cols; c++) {
            const u = (c / CROSS_SEGS) * 2.0 - 1.0;
            const acrossM = u * hw;
            const wx = curr.x + px * acrossM;
            const wz = curr.z + pz * acrossM;
            const wy = curr.waterY;
            const idx = r * cols + c;

            positions[idx * 3] = wx - cx;
            positions[idx * 3 + 1] = wy;
            positions[idx * 3 + 2] = wz - cz;

            depths[idx] = wy - getTerrainHeight(wx, wz);
            flowDirs[idx * 2] = tx;
            flowDirs[idx * 2 + 1] = tz;
            riverUvs[idx * 2] = acrossM;
            riverUvs[idx * 2 + 1] = curr.alongMeters;
            edgeFades[idx] = rowFade;
            flowSpeeds[idx] = rowSpeed;
          }
        }

        for (let r = 0; r < rows - 1; r++) {
          for (let c = 0; c < CROSS_SEGS; c++) {
            const a = r * cols + c;
            const b = a + 1;
            const d0 = a + cols;
            const d1 = d0 + 1;
            indices.push(a, d0, b, b, d0, d1);
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
        geo.setAttribute('aFlowDir', new THREE.BufferAttribute(flowDirs, 2));
        geo.setAttribute('aRiverUv', new THREE.BufferAttribute(riverUvs, 2));
        geo.setAttribute('aEdgeFade', new THREE.BufferAttribute(edgeFades, 1));
        geo.setAttribute('aFlowSpeed', new THREE.BufferAttribute(flowSpeeds, 1));
        geo.setIndex(indices);
        geo.computeVertexNormals();

        const mesh = new THREE.Mesh(geo, matObj.mat);
        mesh.position.set(cx, 0, cz);
        mesh.renderOrder = 1;
        mesh.visible = false;
        scene.add(mesh);

        segments.push({
          mesh,
          centerX: cx,
          centerZ: cz,
          maxDistSq: 1020 * 1020
        });
      }
    }
  }

  return { segments, uniformList };
}

export function createCreekWater(scene, lighting) {
  const mw = getMacroWorld();

  // 1. Dynamic Atlantic Ocean covering the entire 25 km coast
  const atlanticOcean = buildDynamicAtlanticOcean(scene);

  const sharedWaterMatFactory = ({
    speed,
    murkiness,
    waterColor,
    shallowColor,
    waveScale,
    useRiverUv = false,
    lantern0 = new THREE.Vector3(0, -999, 0),
    lantern1 = new THREE.Vector3(0, -999, 0)
  }) => {
    const uniforms = createWaterUniforms({
      speed,
      murkiness,
      waterColor,
      shallowColor,
      waveScale,
      isOcean: false,
      useRiverUv,
      lantern0,
      lantern1
    });
    const mat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    return { mat, uniforms };
  };

  // 2. All 7 Natural Lakes
  const macroLakes = buildMacroLakes(scene, sharedWaterMatFactory);

  // 3. All 6 Unified Frontier Rivers (lake-clipped, confluence-feathered, true downstream UVs!)
  const unifiedRivers = buildUnifiedRiverSegments(scene, sharedWaterMatFactory);

  // 4. All Waterfalls anchored to exact river cliff brackets (exact upperY -> exact lowerY!)
  const waterfalls = [];
  for (const wf of mw.waterfalls) {
    const isEastern = wf.id === 'eastern_river_highland_falls';
    const yaw = wf.flowDirX !== undefined ? Math.atan2(wf.flowDirX, wf.flowDirZ) : 0;
    waterfalls.push(
      buildWaterfallFeature(scene, {
        x: wf.lipX ?? wf.x,
        z: wf.lipZ ?? wf.z,
        upperY: wf.upperY ?? wf.elevation,
        lowerY: wf.lowerY ?? (wf.elevation - wf.dropMeters),
        lipHalfWidth: wf.halfWidth ?? 8.5,
        forwardThrow: wf.forwardThrow ?? 6.5,
        yaw,
        centerXFn: isEastern ? getEasternRiverCenterX : null,
        maxDist: isEastern ? 560 : 1050
      })
    );
  }

  const uniformPools = [
    atlanticOcean.uniforms,
    ...unifiedRivers.uniformList,
    ...macroLakes.map((l) => l.uniforms)
  ];
  for (const wf of waterfalls) {
    uniformPools.push(wf.curtain.uniforms, wf.foam.uniforms, wf.mist.uniforms);
  }

  const underwaterOverlay = document.createElement('div');
  underwaterOverlay.id = 'underwater-tint';
  Object.assign(underwaterOverlay.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '4',
    background: 'radial-gradient(circle at center, rgba(24, 92, 118, 0.34) 0%, rgba(10, 48, 68, 0.62) 100%)',
    opacity: '0',
    transition: 'opacity 0.14s ease-out'
  });
  document.body.appendChild(underwaterOverlay);

  const _tmpAmbient = new THREE.Color();
  const _uwRiverHits = [];
  let wasUnderwater = false;

  return {
    mesh: unifiedRivers.segments[0]?.mesh || atlanticOcean.mesh,
    oceanMesh: atlanticOcean.mesh,
    update(elapsed, cameraPos = null) {
      if (cameraPos) {
        const cx = cameraPos.x;
        const cz = cameraPos.z;

        const distFromCoast = getCoastlineX(cz) - cx;
        atlanticOcean.mesh.visible = distFromCoast < 1380;
        if (atlanticOcean.mesh.visible) {
          atlanticOcean.recenter(cz);
        }

        for (let i = 0; i < macroLakes.length; i++) {
          const l = macroLakes[i];
          const dx = cx - l.centerX;
          const dz = cz - l.centerZ;
          l.mesh.visible = dx * dx + dz * dz <= l.maxDistSq;
        }

        for (let i = 0; i < unifiedRivers.segments.length; i++) {
          const seg = unifiedRivers.segments[i];
          const dx = cx - seg.centerX;
          const dz = cz - seg.centerZ;
          seg.mesh.visible = dx * dx + dz * dz <= seg.maxDistSq;
        }

        for (let i = 0; i < waterfalls.length; i++) {
          const wf = waterfalls[i];
          const dx = cx - wf.centerX;
          const dz = cz - wf.centerZ;
          const vis = dx * dx + dz * dz <= wf.maxDistSq;
          wf.curtain.mesh.visible = vis;
          wf.foam.mesh.visible = vis;
          wf.mist.mesh.visible = vis;
        }

        // Underwater tint across Ocean, all 7 Lakes, and all 6 Rivers
        let isUnderwater = cx > getCoastlineX(cz) && cameraPos.y < atlanticOcean.oceanY;
        if (!isUnderwater) {
          const lake = mw.queryLake(cx, cz);
          if (lake && lake.inside && cameraPos.y < lake.waterY) isUnderwater = true;
        }
        if (!isUnderwater) {
          const revs = mw.queryRiversAt(cx, cz, _uwRiverHits);
          for (let i = 0; i < revs.length; i++) {
            if (revs[i].dist <= revs[i].halfWidth + 1.2 && cameraPos.y < revs[i].waterY) {
              isUnderwater = true;
              break;
            }
          }
        }
        if (isUnderwater !== wasUnderwater) {
          wasUnderwater = isUnderwater;
          underwaterOverlay.style.opacity = isUnderwater ? '1' : '0';
        }
      }

      if (lighting) {
        _tmpAmbient.copy(lighting.hemiLight.color).multiplyScalar(lighting.hemiLight.intensity * 0.85);
        const sunScale = lighting.sunLight.intensity * 0.24;
        const moonScale = lighting.moonLight.intensity * 0.55;
        _tmpAmbient.r += lighting.sunLight.color.r * sunScale + lighting.moonLight.color.r * moonScale;
        _tmpAmbient.g += lighting.sunLight.color.g * sunScale + lighting.moonLight.color.g * moonScale;
        _tmpAmbient.b += lighting.sunLight.color.b * sunScale + lighting.moonLight.color.b * moonScale;
      }

      const lanternFactor = lighting
        ? Math.min(1, lighting.skyUniforms.uNightFactor.value * 1.25 + 0.15 * (1.0 - Math.min(1, lighting.sunLight.intensity)))
        : 0;

      for (let i = 0; i < uniformPools.length; i++) {
        const u = uniformPools[i];
        u.uTime.value = elapsed;
        if (!lighting) continue;
        u.uZenithColor.value.copy(lighting.skyUniforms.uZenithColor.value);
        u.uHorizonColor.value.copy(lighting.skyUniforms.uHorizonColor.value);
        u.uSunDir.value.copy(lighting.skyUniforms.uSunDir.value);
        u.uSunColor.value.copy(lighting.skyUniforms.uSunColor.value);
        u.uSunIntensity.value = lighting.skyUniforms.uSunIntensity.value;
        u.uMoonDir.value.copy(lighting.skyUniforms.uMoonDir.value);
        u.uNightFactor.value = lighting.skyUniforms.uNightFactor.value;
        u.uFogColor.value.copy(lighting.fog.color);
        u.uFogDensity.value = lighting.fog.density;
        u.uAmbientLight.value.copy(_tmpAmbient);
        u.uLanternFactor.value = lanternFactor;
      }
    }
  };
}
