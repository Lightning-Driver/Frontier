// Time-of-Day Daily Schedules & Collision-Safe Settlement Anchor Layouts
// Syncs directly to lighting.timeHours (0..24) and 1865 curfews across all 20 settlements & 6 Native villages!

import { NPC_JOB, NPC_JOB_META } from './npcSocial.js';

/**
 * Settlement-local anchor coordinates (relative to settlement originX, originZ)
 * placed cleanly on sidewalks, porches, yards, docks, and open lanes so NPCs never clip inside walls!
 */
const TIER_ANCHORS = {
  port_city: {
    // Flagstone sidewalk spine along Main Cobblestone Ave (lz = -6.8 North, +6.8 South)
    strollWaypoints: [
      [-64, -6.6], [-34, -6.6], [-10, -6.6], [14, -6.6], [34, -6.6], [62, -6.6], [82, -6.6],
      [82,  6.6], [62,  6.6], [34,  6.6], [14,  6.6], [-10,  6.6], [-34,  6.6], [-64,  6.6]
    ],
    zones: {
      outfitter:    [{ x: -31.0, z: -8.2, yaw: 0 }, { x: -28.0, z: -7.4, yaw: -0.3 }],
      bank:         [{ x:  14.0, z: -8.2, yaw: 0 }, { x:  17.2, z: -7.4, yaw: -0.2 }],
      tavern:       [{ x:  31.5, z: -8.2, yaw: 0 }, { x:  35.0, z: -7.2, yaw: -0.4 }, { x: 28.2, z: -7.4, yaw: 0.4 }],
      marshal:      [{ x:  68.0, z: -8.2, yaw: 0 }, { x:  63.0, z: -6.8, yaw: -Math.PI * 0.5 }],
      livery:       [{ x: -70.0, z:  8.4, yaw: Math.PI }, { x: -74.0, z: 9.2, yaw: Math.PI }],
      depot:        [{ x: -18.0, z: -38.5, yaw: 0 }, { x: -12.0, z: -37.2, yaw: -0.4 }],
      docks:        [{ x:  86.0, z: -9.5, yaw: -Math.PI * 0.5 }, { x: 86.0, z: 8.5, yaw: -Math.PI * 0.5 }, { x: 82.0, z: -16.0, yaw: 0.4 }],
      foundry:      [{ x:  49.0, z: 24.0, yaw: 0 }, { x:  53.0, z: 32.0, yaw: -0.6 }],
      caravan_yard: [{ x: -66.0, z: -9.5, yaw: 0.3 }, { x: -62.0, z: -15.5, yaw: 0.7 }],
      market:       [{ x:  11.5, z:  6.9, yaw: Math.PI }, { x: -40.0, z: 6.9, yaw: Math.PI }, { x: -4.0, z: -6.8, yaw: 0 }],
      plaza:        [{ x:  44.0, z:  6.8, yaw: Math.PI }, { x:  -4.0, z:  6.8, yaw: Math.PI }, { x: 24.0, z: -6.8, yaw: 0 }, { x: 56.0, z: -6.8, yaw: 0 }]
    },
    homes: [
      { x: -48, z:  28 }, { x: -24, z:  32 }, { x:   4, z:  32 }, { x:  28, z:  32 },
      { x: -48, z: -32 }, { x:   8, z: -32 }, { x:  36, z: -32 }, { x:  62, z:  32 },
      { x: -12, z:  22 }, { x:  22, z:  22 }, { x:  44, z: -26 }, { x: -38, z:  22 }
    ]
  },

  railhead_town: {
    strollWaypoints: [
      [-34, -6.2], [-18, -6.2], [0, -6.2], [18, -6.2], [34, -6.2],
      [34,   6.2], [18,   6.2], [0,  6.2], [-18,  6.2], [-34,  6.2]
    ],
    zones: {
      outfitter:    [{ x: -21.0, z: -7.8, yaw: 0 }, { x: -17.5, z: -6.8, yaw: -0.3 }],
      bank:         [{ x: -14.0, z: -6.8, yaw: 0 }],
      tavern:       [{ x:  21.0, z: -7.8, yaw: 0 }, { x:  24.5, z: -6.8, yaw: -0.4 }],
      marshal:      [{ x: -21.0, z:  7.8, yaw: Math.PI }, { x: -16.0, z: 6.8, yaw: Math.PI }],
      livery:       [{ x:  21.0, z:  7.8, yaw: Math.PI }, { x:  25.0, z: 7.0, yaw: Math.PI }],
      depot:        [{ x:   0.0, z: -39.0, yaw: 0 }, { x:  6.0, z: -38.0, yaw: -0.4 }],
      docks:        [{ x:   0.0, z: -6.4, yaw: 0 }],
      foundry:      [{ x:  24.0, z:  9.0, yaw: Math.PI }],
      caravan_yard: [{ x: -34.0, z: -6.8, yaw: 0.5 }, { x: 34.0, z: 6.8, yaw: -2.2 }],
      market:       [{ x:  -6.0, z: -6.4, yaw: 0 }, { x:  6.0, z:  6.4, yaw: Math.PI }],
      plaza:        [{ x:   0.0, z:  6.4, yaw: Math.PI }, { x:  0.0, z: -6.4, yaw: 0 }, { x: 10.0, z: -6.4, yaw: 0 }]
    },
    homes: [
      { x: -34, z:  22 }, { x: -12, z:  26 }, { x:  12, z:  26 }, { x:  34, z:  22 },
      { x: -34, z: -24 }, { x: -12, z: -26 }, { x:  12, z: -26 }, { x:  34, z: -24 },
      { x: -26, z:  16 }, { x:  26, z:  16 }, { x: -26, z: -18 }, { x:  26, z: -18 }
    ]
  },

  frontier_settlement: {
    strollWaypoints: [
      [-24, -5.8], [-10, -5.8], [6, -5.8], [22, -5.8],
      [22,   5.8], [6,   5.8], [-10, 5.8], [-24, 5.8]
    ],
    zones: {
      outfitter:    [{ x: -14.0, z: -6.8, yaw: 0 }],
      bank:         [{ x: -10.0, z: -6.4, yaw: 0 }],
      tavern:       [{ x:  14.0, z: -6.8, yaw: 0 }, { x: 17.5, z: -6.0, yaw: -0.4 }],
      marshal:      [{ x: -14.0, z:  6.8, yaw: Math.PI }],
      livery:       [{ x:  14.0, z:  6.8, yaw: Math.PI }],
      depot:        [{ x:   0.0, z: -6.2, yaw: 0 }],
      docks:        [{ x:   0.0, z:  6.2, yaw: Math.PI }],
      foundry:      [{ x:  16.0, z:  7.2, yaw: Math.PI }],
      caravan_yard: [{ x: -24.0, z: -6.2, yaw: 0.4 }],
      market:       [{ x:  -4.0, z: -6.0, yaw: 0 }, { x: 4.0, z: 6.0, yaw: Math.PI }],
      plaza:        [{ x:   0.0, z: -6.0, yaw: 0 }, { x: 0.0, z: 6.0, yaw: Math.PI }]
    },
    homes: [
      { x: -22, z:  16 }, { x:  0, z:  18 }, { x:  22, z:  16 },
      { x: -22, z: -16 }, { x:  0, z: -18 }, { x:  22, z: -16 },
      { x: -16, z:  14 }, { x: 16, z:  14 }, { x: -16, z: -14 }, { x: 16, z: -14 },
      { x:  -8, z:  16 }, { x:  8, z: -16 }
    ]
  },

  native_village: {
    strollWaypoints: [
      [8, -6], [10, 5], [2, 11], [-8, 8], [-11, -2], [-6, -10], [4, -10]
    ],
    zones: {
      camp_fire:  [{ x:  3.2, z:  2.2, yaw: -2.2 }, { x: -3.2, z:  2.4, yaw: 2.2 }, { x: 0.0, z: -3.6, yaw: 0 }],
      lodge_ring: [{ x: 11.0, z: -6.5, yaw: -2.0 }, { x: -11.5, z: -5.5, yaw: 2.0 }, { x: 10.5, z: 7.5, yaw: -1.1 }, { x: -10.5, z: 8.0, yaw: 1.1 }],
      perimeter:  [{ x: 18.0, z:  0.0, yaw:  1.5 }, { x: -18.0, z:  0.0, yaw: -1.5 }, { x: 0.0, z: 18.5, yaw: 0 }, { x: 0.0, z: -18.5, yaw: Math.PI }]
    },
    homes: [
      { x:  13, z: -8 }, { x: -13, z: -7 }, { x:  12, z:  9 }, { x: -12, z:  9 },
      { x:   0, z: 14 }, { x:   0, z: -14 }, { x:  15, z:  2 }, { x: -15, z:  2 },
      { x:   8, z: -12 }, { x: -8, z: -12 }, { x:   8, z: 12 }, { x:  -8, z: 12 }
    ]
  }
};

export function getTierLayout(locationMeta) {
  if (!locationMeta) return TIER_ANCHORS.frontier_settlement;
  if (locationMeta.isNative || locationMeta.tribe) return TIER_ANCHORS.native_village;
  if (locationMeta.tier === 'port_city') return TIER_ANCHORS.port_city;
  if (locationMeta.tier === 'railhead_town') return TIER_ANCHORS.railhead_town;
  return TIER_ANCHORS.frontier_settlement;
}

/**
 * Evaluates an NPC's current daily schedule phase, target world anchor, activity label,
 * and whether they should socialize with nearby friends/spouses or retire indoors for night curfew!
 */
export function evaluateNpcSchedule(profile, locationMeta, timeHours) {
  const layout = getTierLayout(locationMeta);
  const jobMeta = NPC_JOB_META[profile.job] || NPC_JOB_META[NPC_JOB.HOMESTEADER];

  // Stagger hour slightly per NPC so the whole town doesn't march in robotic lockstep!
  const h = ((timeHours + profile.scheduleOffset) % 24 + 24) % 24;
  const ox = locationMeta.x;
  const oz = locationMeta.z;

  const pickFromZone = (zoneKey) => {
    const list = layout.zones[zoneKey] || layout.zones.plaza || layout.zones.camp_fire;
    const slot = list[profile.id % list.length];
    // Add small deterministic personal offset (~0.9m) so coworkers don't stack on the exact same spot!
    const angle = ((profile.seed % 360) * Math.PI) / 180;
    const spread = 0.65 + ((profile.id % 3) * 0.45);
    return {
      x: ox + slot.x + Math.cos(angle) * spread,
      z: oz + slot.z + Math.sin(angle) * spread,
      yaw: slot.yaw ?? 0
    };
  };

  const homeSlot = layout.homes[profile.homeSlot % layout.homes.length];
  const homePt = { x: ox + homeSlot.x, z: oz + homeSlot.z, yaw: 0 };

  // 1. Night Curfew (21:30 .. 05:30) — syncs with lighting.js 1865 curfews!
  if (h >= 21.5 || h < 5.5) {
    if (profile.job === NPC_JOB.MARSHAL) {
      return {
        phase: 'night_patrol',
        activityLabel: 'Walking night watch patrol',
        target: pickFromZone('marshal'),
        stroll: true,
        seekSocial: false,
        retiredIndoors: false
      };
    }
    if (profile.job === NPC_JOB.BARTENDER) {
      return {
        phase: 'night_work',
        activityLabel: 'Tending the late tavern bar',
        target: pickFromZone('tavern'),
        stroll: false,
        seekSocial: false,
        retiredIndoors: false
      };
    }
    if (jobMeta.curfewStayOut && (profile.id % 3 === 0)) {
      return {
        phase: 'late_tavern',
        activityLabel: 'Lingering under the late lamps',
        target: pickFromZone(locationMeta.isNative ? 'camp_fire' : 'tavern'),
        stroll: false,
        seekSocial: true,
        retiredIndoors: false
      };
    }
    return {
      phase: 'night_rest',
      activityLabel: 'Resting indoors for the night',
      target: homePt,
      stroll: false,
      seekSocial: false,
      retiredIndoors: true
    };
  }

  // 2. Dawn Wake-Up (05:30 .. 07:30)
  if (h >= 5.5 && h < 7.5) {
    const earlyWorker =
      profile.job === NPC_JOB.DOCKWORKER ||
      profile.job === NPC_JOB.BLACKSMITH ||
      profile.job === NPC_JOB.FOUNDRY_WORKER ||
      profile.job === NPC_JOB.STABLEHAND ||
      profile.job === NPC_JOB.TRIBAL_HUNTER;
    return {
      phase: 'dawn',
      activityLabel: earlyWorker ? `Opening up for the morning (${jobMeta.label})` : 'Taking the crisp morning air',
      target: earlyWorker ? pickFromZone(jobMeta.workAnchor) : pickFromZone(locationMeta.isNative ? 'camp_fire' : 'plaza'),
      stroll: !earlyWorker,
      seekSocial: !earlyWorker,
      retiredIndoors: false
    };
  }

  // 3. Midday Break & Socializing (12:00 .. 13:30)
  if (h >= 12.0 && h < 13.5) {
    return {
      phase: 'midday_break',
      activityLabel: 'On midday break in town',
      target: pickFromZone(locationMeta.isNative ? 'camp_fire' : (profile.id % 2 === 0 ? 'tavern' : 'market')),
      stroll: profile.id % 3 === 0,
      seekSocial: true,
      retiredIndoors: false
    };
  }

  // 4. Evening Social Hour (17:45 .. 21:30) — gather near taverns, porches, campfires with spouses & friends!
  if (h >= 17.75 && h < 21.5) {
    const socialZone = locationMeta.isNative ? 'camp_fire' : (profile.id % 3 === 0 ? 'plaza' : 'tavern');
    return {
      phase: 'evening_social',
      activityLabel: locationMeta.isNative ? 'Gathering around the village fire' : 'Unwinding for the evening',
      target: pickFromZone(socialZone),
      stroll: profile.id % 4 === 0,
      seekSocial: true,
      retiredIndoors: false
    };
  }

  // 5. Morning & Afternoon Work Shifts (07:30 .. 12:00 and 13:30 .. 17:45)
  const isPatrolJob =
    profile.job === NPC_JOB.MARSHAL ||
    profile.job === NPC_JOB.HOMESTEADER ||
    profile.job === NPC_JOB.TRIBAL_SCOUT;

  return {
    phase: 'work',
    activityLabel: `Working — ${jobMeta.label}`,
    target: pickFromZone(jobMeta.workAnchor),
    stroll: isPatrolJob,
    seekSocial: profile.job === NPC_JOB.HOMESTEADER,
    retiredIndoors: false
  };
}
