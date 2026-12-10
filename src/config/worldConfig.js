// Macro world configuration (1 Three.js unit = 1 meter)
export const WORLD_CONFIG = {
  widthMeters: 40_000,   // East-West: 40 km
  depthMeters: 25_000,   // North-South: 25 km

  // Port Merrick local corridor anchor constants
  prototypeBounds: {
    minX: -37_000,
    maxX: 3_000,
    minZ: -12_500,
    maxZ: 12_500,
    coastlineX: 315, // Atlantic seawall / coastline at Port Merrick
    railZ: -56       // East-West railroad corridor leaving Port Merrick
  },

  // Primary Quick-Travel & Showcase Settlement Anchors (spread to full 40 km x 25 km macro scale!)
  settlements: {
    portMerrick: {
      id: 'port_merrick',
      name: 'Port Merrick',
      subtitle: 'Eastern Industrial Port City',
      tier: 'industrial_port_city',
      x: 215,
      z: 0,
      radiusX: 102,
      radiusZ: 82,
      spawn: { x: 288, z: 0, yaw: Math.PI / 2 } // Looking West down Main Cobblestone Ave
    },
    hollowbrook: {
      id: 'hollowbrook',
      name: 'Hollowbrook',
      subtitle: 'County Seat & Railhead Town',
      tier: 'county_seat_railhead',
      x: -1650,
      z: 180,
      radiusX: 62,
      radiusZ: 60,
      spawn: { x: -1604, z: 180, yaw: Math.PI / 2 }
    },
    ashfordCreek: {
      id: 'ashford_creek',
      name: 'Ashford Creek',
      subtitle: 'Rolling Borderlands Frontier Town',
      tier: 'western_settlement',
      x: -4400,
      z: -620,
      radiusX: 42,
      radiusZ: 34,
      spawn: { x: -4378, z: -620, yaw: Math.PI / 2 }
    },
    scarletGorge: {
      id: 'scarlet_gorge_overlook',
      name: 'Scarlet Gorge',
      subtitle: 'Great Red-Rock Chasm Overlook',
      tier: 'landmark',
      x: -24200,
      z: 4550,
      radiusX: 60,
      radiusZ: 60,
      spawn: { x: -24200, z: 4545, yaw: Math.PI }
    },
    silverpeak: {
      id: 'silverpeak',
      name: 'Silverpeak Diggings',
      subtitle: 'Mountain Mining Ridges',
      tier: 'western_settlement',
      x: -31200,
      z: -5100,
      radiusX: 42,
      radiusZ: 34,
      spawn: { x: -31178, z: -5100, yaw: Math.PI / 2 }
    }
  },

  // Legacy aliases kept for compatibility
  villageName: 'Port Merrick',
  villageRegion: 'Eastern Seaboard',

  // Railroad tracks & ground ballast are revealed progressively as tracks are built westward
  showRailBallast: false,

  // Full in-game day duration in real seconds at 1.0x cycle speed (12 minutes real time)
  dayDurationSeconds: 720,

  // Starting time of day in hours (0..24) — crisp golden morning light
  initialTimeHours: 7.75,

  // Stylized Frontier palette (warm atmospheric Firewatch-inspired tones)
  palette: {
    grassBase: 0x5c6e3b,
    grassHigh: 0x778446,
    dirtRoad: 0x9b7a54,
    cobbleBase: 0x6e6962,
    railBallast: 0x635d56,
    creekBed: 0x8c7e65,
    riverBedDeep: 0x5c685e,
    sandCoast: 0xb79f78,
    rock: 0x6f6860,
    pineDark: 0x26412f,
    pineMid: 0x33533a,
    oakWarm: 0x637336,
    oakAmber: 0x9c6e33,
    water: 0x3a6e7c,
    oceanDeep: 0x1d4760,
    oceanShallow: 0x356e80
  }
};
