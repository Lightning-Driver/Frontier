// Modular 1865 Wild West Interactable Wagon Definitions
// Defines vehicle classes, horse hitch slots, driver/passenger anchors, wheel specs & handling.

export const WAGON_TYPES = Object.freeze({
  buckboard: {
    id: 'buckboard',
    name: 'Spring Buckboard',
    subtitle: 'Light 1-Horse Utility Wagon',
    maxPacks: 4,
    buyPrice: 95,
    rentPrice: 12,
    requiredHorses: 1,
    maxHorses: 1,
    maxGait: 3, // Up to Canter
    speedScale: 0.92,
    turnRateScale: 0.92,
    wheelBase: 2.15,
    trackWidth: 1.56,
    frontWheelRadius: 0.46,
    rearWheelRadius: 0.56,
    bodyLength: 2.85,
    bodyWidth: 1.48,
    bodyHeight: 1.45,
    colliderHalfX: 0.92,
    colliderHalfZ: 1.55,
    // Local space (+Z is forward, +Y is up)
    hitchSlots: [
      { id: 'center', label: 'Shafts', x: 0.0, z: 2.75, traceAnchorL: [-0.36, 0.72, 1.42], traceAnchorR: [0.36, 0.72, 1.42] }
    ],
    hitchZone: { x: 0, z: 2.45, radius: 2.6 },
    driverSeat: { x: 0.24, y: 1.06, z: 0.62, exitX: 1.45, exitZ: 0.65, interactZ: 0.75, interactRadius: 2.3 },
    passengerSeat: { x: -0.22, y: 0.78, z: -0.58, faceYawOffset: 0, exitX: -1.45, exitZ: -0.85, interactZ: -0.95, interactRadius: 2.4, label: 'Wagon Bed' },
    palette: {
      wood: '#7d5330',
      woodTrim: '#4f321c',
      accent: '#2f3d32',
      iron: '#2b2a29',
      brass: '#c99c46',
      seat: '#3a2417'
    }
  },

  buggy: {
    id: 'buggy',
    name: 'Frontier Phaeton Buggy',
    subtitle: 'Fast 1-Horse Town Carriage',
    maxPacks: 2,
    buyPrice: 120,
    rentPrice: 14,
    requiredHorses: 1,
    maxHorses: 1,
    maxGait: 4, // Nimble enough for Gallop!
    speedScale: 1.0,
    turnRateScale: 1.05,
    wheelBase: 1.85,
    trackWidth: 1.52,
    frontWheelRadius: 0.54,
    rearWheelRadius: 0.64,
    bodyLength: 2.35,
    bodyWidth: 1.40,
    bodyHeight: 2.08,
    colliderHalfX: 0.88,
    colliderHalfZ: 1.30,
    hitchSlots: [
      { id: 'center', label: 'Shafts', x: 0.0, z: 2.55, traceAnchorL: [-0.34, 0.78, 1.24], traceAnchorR: [0.34, 0.78, 1.24] }
    ],
    hitchZone: { x: 0, z: 2.25, radius: 2.5 },
    driverSeat: { x: 0.26, y: 1.12, z: 0.05, exitX: 1.42, exitZ: 0.15, interactZ: 0.25, interactRadius: 2.2 },
    passengerSeat: { x: -0.28, y: 1.12, z: 0.05, faceYawOffset: 0, exitX: -1.42, exitZ: 0.15, interactZ: -0.55, interactRadius: 2.2, label: 'Passenger Seat' },
    palette: {
      wood: '#242225',
      woodTrim: '#6b2323',
      accent: '#1d1c1e',
      iron: '#242324',
      brass: '#dfb256',
      seat: '#5c261c'
    }
  },

  prairie_schooner: {
    id: 'prairie_schooner',
    name: 'Covered Prairie Schooner',
    subtitle: '2-Horse Migration Wagon',
    maxPacks: 8,
    buyPrice: 185,
    rentPrice: 20,
    requiredHorses: 2,
    maxHorses: 2,
    maxGait: 3, // Steady heavy wagon up to Canter
    speedScale: 0.82,
    turnRateScale: 0.72,
    wheelBase: 2.75,
    trackWidth: 1.82,
    frontWheelRadius: 0.54,
    rearWheelRadius: 0.68,
    bodyLength: 3.95,
    bodyWidth: 1.72,
    bodyHeight: 2.72,
    colliderHalfX: 1.08,
    colliderHalfZ: 2.12,
    hitchSlots: [
      { id: 'left_wheeler',  label: 'Left Harness',  x: -0.62, z: 3.35, traceAnchorL: [-0.94, 0.76, 1.98], traceAnchorR: [-0.30, 0.76, 1.98] },
      { id: 'right_wheeler', label: 'Right Harness', x:  0.62, z: 3.35, traceAnchorL: [ 0.30, 0.76, 1.98], traceAnchorR: [ 0.94, 0.76, 1.98] }
    ],
    hitchZone: { x: 0, z: 3.10, radius: 3.1 },
    driverSeat: { x: 0.26, y: 1.38, z: 1.32, exitX: 1.65, exitZ: 1.35, interactZ: 1.35, interactRadius: 2.5 },
    passengerSeat: { x: 0.0, y: 1.02, z: -0.55, faceYawOffset: 0, exitX: 0.0, exitZ: -2.65, interactZ: -1.65, interactRadius: 2.6, label: 'Covered Bed' },
    palette: {
      wood: '#785032',
      woodTrim: '#4c301c',
      accent: '#e5dcc8', // Weathered prairie canvas
      iron: '#292827',
      brass: '#c99c46',
      seat: '#4b2d1b'
    }
  },

  stagecoach: {
    id: 'stagecoach',
    name: 'Concord Stagecoach',
    subtitle: '4-Horse Overland Coach',
    maxPacks: 6,
    buyPrice: 260,
    rentPrice: 28,
    requiredHorses: 4,
    maxHorses: 4,
    maxGait: 3, // Fast overland mail coach
    speedScale: 0.88,
    turnRateScale: 0.65,
    wheelBase: 2.95,
    trackWidth: 1.88,
    frontWheelRadius: 0.56,
    rearWheelRadius: 0.74,
    bodyLength: 4.10,
    bodyWidth: 1.80,
    bodyHeight: 2.65,
    colliderHalfX: 1.12,
    colliderHalfZ: 2.20,
    hitchSlots: [
      { id: 'left_wheeler',  label: 'Left Wheeler',  x: -0.64, z: 3.45, traceAnchorL: [-0.96, 0.78, 2.08], traceAnchorR: [-0.32, 0.78, 2.08] },
      { id: 'right_wheeler', label: 'Right Wheeler', x:  0.64, z: 3.45, traceAnchorL: [ 0.32, 0.78, 2.08], traceAnchorR: [ 0.96, 0.78, 2.08] },
      { id: 'left_leader',   label: 'Left Leader',   x: -0.64, z: 6.15, traceAnchorL: [-0.96, 0.78, 4.78], traceAnchorR: [-0.32, 0.78, 4.78] },
      { id: 'right_leader',  label: 'Right Leader',  x:  0.64, z: 6.15, traceAnchorL: [ 0.32, 0.78, 4.78], traceAnchorR: [ 0.96, 0.78, 4.78] }
    ],
    hitchZone: { x: 0, z: 3.40, radius: 3.4 },
    driverSeat: { x: 0.28, y: 1.98, z: 1.38, exitX: 1.72, exitZ: 1.45, interactZ: 1.45, interactRadius: 2.6 },
    passengerSeat: { x: 0.0, y: 1.16, z: -0.25, faceYawOffset: 0, exitX: 1.65, exitZ: -0.20, interactZ: -0.25, interactRadius: 2.5, label: 'Coach Cabin' },
    palette: {
      wood: '#8b241d', // Iconic Concord crimson
      woodTrim: '#d8a642', // Gold scrollwork trim
      accent: '#2a221d', // Black leather roof & boot
      iron: '#262524',
      brass: '#e6ba55',
      seat: '#6c2a21'
    }
  }
});

export function getWagonSpec(typeId) {
  return WAGON_TYPES[typeId] || WAGON_TYPES.buckboard;
}
