// 1865 Frontier Firearms Catalog — Deliberate Ballistics, Handling, Range Falloff & Recoil Specs
// Revolver (mid-range sidearm), Lever-Action Carbine (long-range precision), Coach Shotgun (short-range devastator).

export const WEAPON_IDS = Object.freeze([
  'revolver_colt',
  'carbine_rifle',
  'coach_shotgun'
]);

export const WEAPON_SPECS = Object.freeze({
  revolver_colt: {
    id: 'revolver_colt',
    name: '1865 Frontier Revolver',
    shortName: 'Revolver',
    roleLabel: 'Mid-Range Sidearm',
    slotKey: '6',
    icon: '🔫',
    ammoItemId: 'ammo_revolver',
    ammoLabel: '.44',
    magSize: 6,
    pellets: 1,
    baseDamage: 40,
    effectiveRange: 55,
    maxRange: 120,
    minDamageFrac: 0.42,
    fireInterval: 0.56,       // Deliberate single-action hammer cock
    chamberActionDelay: 0.24, // Audible hammer-cock after firing
    chamberActionSound: 'hammer_cock',
    reloadMode: 'shell_by_shell',
    reloadStepTime: 0.52,
    reloadStartDelay: 0.28,
    spreadHip: 0.017,
    spreadAds: 0.0042,
    adsFov: 54,
    adsSpeed: 12.0,
    recoilPitch: 0.056,
    recoilYaw: 0.016,
    recoilKickZ: 0.065,
    recoilKickRotX: 0.36,
    twoHanded: false,
    crosshairStyle: 'cross',
    muzzleLightIntensity: 16,
    smokeCount: 3,
    // 1st-person viewmodel poses (camera-local +X right, +Y up, -Z forward)
    vmHipPos: [0.24, -0.28, -0.40],
    vmCarryRot: [-0.56, 0.14, -0.10],
    vmAdsPos: [0.0, -0.118, -0.36],
    vmReloadPos: [0.16, -0.28, -0.38],
    vmReloadRot: [0.35, 0.42, -0.58]
  },

  carbine_rifle: {
    id: 'carbine_rifle',
    name: 'Lever-Action Carbine',
    shortName: 'Carbine Rifle',
    roleLabel: 'Long-Range Precision',
    slotKey: '7',
    icon: '🎯',
    ammoItemId: 'ammo_rifle',
    ammoLabel: '.44-40',
    magSize: 8,
    pellets: 1,
    baseDamage: 58,
    effectiveRange: 145,
    maxRange: 340,
    minDamageFrac: 0.62,
    fireInterval: 0.94,       // Deliberate lever-action cycle between shots
    chamberActionDelay: 0.32, // Distinct ka-clack lever cycle
    chamberActionSound: 'lever_cycle',
    reloadMode: 'shell_by_shell',
    reloadStepTime: 0.55,
    reloadStartDelay: 0.32,
    spreadHip: 0.025,
    spreadAds: 0.0012,        // Pinpoint long-range iron sights
    adsFov: 36,               // Deep frontier zoom!
    adsSpeed: 9.5,
    recoilPitch: 0.072,
    recoilYaw: 0.012,
    recoilKickZ: 0.085,
    recoilKickRotX: 0.20,
    twoHanded: true,
    crosshairStyle: 'precision',
    muzzleLightIntensity: 20,
    smokeCount: 4,
    vmHipPos: [0.15, -0.27, -0.44],
    vmCarryRot: [-0.14, 0.72, -0.24],
    vmAdsPos: [0.0, -0.106, -0.38],
    vmReloadPos: [0.18, -0.27, -0.44],
    vmReloadRot: [0.25, 0.52, -0.35]
  },

  coach_shotgun: {
    id: 'coach_shotgun',
    name: 'Double-Barrel Coach Shotgun',
    shortName: 'Coach Shotgun',
    roleLabel: 'Short-Range Scattergun',
    slotKey: '8',
    icon: '💥',
    ammoItemId: 'ammo_shotgun',
    ammoLabel: '12G',
    magSize: 2,
    pellets: 8,
    baseDamage: 17,           // 8 × 17 = 136 point-blank raw potential!
    effectiveRange: 19,
    maxRange: 52,
    minDamageFrac: 0.24,
    fireInterval: 0.36,       // Quick double-tap of left & right barrels!
    chamberActionDelay: 0,
    chamberActionSound: null,
    reloadMode: 'break_action',
    reloadStepTime: 1.65,     // Break open -> insert twin shells -> snap breech shut
    reloadStartDelay: 0,
    spreadHip: 0.064,
    spreadAds: 0.044,
    adsFov: 58,
    adsSpeed: 10.5,
    recoilPitch: 0.115,
    recoilYaw: 0.030,
    recoilKickZ: 0.115,
    recoilKickRotX: 0.32,
    twoHanded: true,
    crosshairStyle: 'circle',
    muzzleLightIntensity: 25,
    smokeCount: 6,
    vmHipPos: [0.16, -0.28, -0.42],
    vmCarryRot: [-0.18, 0.68, -0.26],
    vmAdsPos: [0.0, -0.112, -0.37],
    vmReloadPos: [0.16, -0.30, -0.40],
    vmReloadRot: [-0.52, 0.32, -0.22]
  }
});

export function getWeaponSpec(weaponId) {
  return WEAPON_SPECS[weaponId] || null;
}

/**
 * Computes distance-scaled damage per slug/pellet based on each firearm's optimal range band.
 */
export function computeRangeAdjustedDamage(spec, distanceMeters) {
  if (!spec) return 0;
  if (distanceMeters <= spec.effectiveRange) return spec.baseDamage;
  if (distanceMeters >= spec.maxRange) return spec.baseDamage * spec.minDamageFrac;
  const t = (distanceMeters - spec.effectiveRange) / Math.max(1, spec.maxRange - spec.effectiveRange);
  return spec.baseDamage * (1 - t * (1 - spec.minDamageFrac));
}
