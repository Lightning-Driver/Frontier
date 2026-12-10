// Shared Cosmetic Horse Trait Schema, Presets & Witness Descriptor
// Strictly cosmetic customization: every starting horse shares identical speed,
// stamina, and handling so visual choices never grant an unfair advantage.

export const HORSE_STANDARD_STATS = Object.freeze({
  reverseSpeed: 2.2,
  walkSpeed: 3.6,
  trotSpeed: 6.8,
  canterSpeed: 10.6,
  gallopSpeed: 15.0,
  jumpSpeed: 8.2
});

export const HORSE_GAITS = Object.freeze([
  { index: -1, id: 'reverse',    label: 'Reverse',    speed: -2.2, turnRate: 1.35 },
  { index:  0, id: 'standstill', label: 'Standstill', speed:  0.0, turnRate: 1.55 },
  { index:  1, id: 'walk',       label: 'Walk',       speed:  3.6, turnRate: 1.75 },
  { index:  2, id: 'trot',       label: 'Trot',       speed:  6.8, turnRate: 1.50 },
  { index:  3, id: 'canter',     label: 'Canter',     speed: 10.6, turnRate: 1.25 },
  { index:  4, id: 'gallop',     label: 'Gallop',     speed: 15.0, turnRate: 1.02 }
]);

export function getHorseGaitByIndex(idx) {
  const clamped = Math.max(-1, Math.min(4, Math.round(idx)));
  return HORSE_GAITS[clamped + 1];
}

export const HORSE_BUILD_PRESETS = [
  { id: 'mustang',       label: 'Mustang',       height: 1.49, musculature: 0.96, neckArch: 0.96, legFeathering: 'none',  headProfile: 'straight', baseSpeed: 1.02, baseStamina: 118, pullPower: 0.95, basePrice: 55, roleTag: 'Hardy Endurance' },
  { id: 'quarter_horse', label: 'Quarter Horse', height: 1.56, musculature: 1.08, neckArch: 1.00, legFeathering: 'none',  headProfile: 'straight', baseSpeed: 1.06, baseStamina: 100, pullPower: 1.05, basePrice: 60, roleTag: 'Quick & Balanced' },
  { id: 'thoroughbred',  label: 'Thoroughbred',  height: 1.65, musculature: 0.86, neckArch: 1.08, legFeathering: 'none',  headProfile: 'dished',   baseSpeed: 1.16, baseStamina: 88,  pullPower: 0.85, basePrice: 95, roleTag: 'Fastest Runner' },
  { id: 'warmblood',     label: 'Warmblood',     height: 1.66, musculature: 1.02, neckArch: 1.15, legFeathering: 'none',  headProfile: 'straight', baseSpeed: 1.04, baseStamina: 108, pullPower: 1.10, basePrice: 75, roleTag: 'All-Rounder' },
  { id: 'morgan',        label: 'Morgan',        height: 1.52, musculature: 1.04, neckArch: 1.22, legFeathering: 'light', headProfile: 'dished',   baseSpeed: 0.98, baseStamina: 124, pullPower: 1.08, basePrice: 68, roleTag: 'Tireless Trail' },
  { id: 'draft',         label: 'Draft Horse',   height: 1.72, musculature: 1.22, neckArch: 1.12, legFeathering: 'heavy', headProfile: 'roman',    baseSpeed: 0.84, baseStamina: 136, pullPower: 1.38, basePrice: 80, roleTag: 'Heavy Wagon Puller' }
];

function seededUnit(seed) {
  let s = (seed >>> 0) || 1;
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  return (s & 0xfffffff) / 0x10000000;
}

/**
 * Computes horse speed multiplier & stamina from its breed.
 * Starter horses (randomize=false) receive exact base breed stats;
 * stable / world horses (randomize=true) get slight +/-8% natural variation.
 */
export function getBreedStats(buildPreset, { randomize = false, seed = null } = {}) {
  const bp = HORSE_BUILD_PRESETS.find((b) => b.id === buildPreset) || HORSE_BUILD_PRESETS[1];
  let speedMult = bp.baseSpeed;
  let maxStamina = bp.baseStamina;
  if (randomize) {
    const r1 = seed !== null ? seededUnit(seed ^ 0x2f6e2b1) : Math.random();
    const r2 = seed !== null ? seededUnit(seed ^ 0x7a1c4d3) : Math.random();
    speedMult = Math.round(bp.baseSpeed * (0.92 + r1 * 0.16) * 100) / 100;
    maxStamina = Math.round(bp.baseStamina * (0.92 + r2 * 0.16));
  }
  const qualityRatio = (speedMult / bp.baseSpeed + maxStamina / bp.baseStamina) * 0.5;
  const price = Math.round(bp.basePrice * qualityRatio);
  return {
    breedId: bp.id,
    breedLabel: bp.label,
    roleTag: bp.roleTag,
    speedMult,
    maxStamina,
    pullPower: bp.pullPower,
    basePrice: bp.basePrice,
    price
  };
}

export const HORSE_HEAD_PROFILES = [
  { id: 'straight', label: 'Straight' },
  { id: 'dished',   label: 'Refined / Dished' },
  { id: 'roman',    label: 'Roman / Bold' }
];

export const HORSE_FEATHERING_OPTIONS = [
  { id: 'none',  label: 'Clean Legs' },
  { id: 'light', label: 'Light Feathers' },
  { id: 'heavy', label: 'Heavy Draft' }
];

export const HORSE_COAT_COLORS = [
  { id: 'bay',           label: 'Warm Bay',       hex: '#7c4422' },
  { id: 'blood_bay',     label: 'Blood Bay',      hex: '#6d2a18' },
  { id: 'dark_bay',      label: 'Dark Bay',       hex: '#462617' },
  { id: 'chestnut',      label: 'Chestnut',       hex: '#944a24' },
  { id: 'sorrel',        label: 'Copper Sorrel',  hex: '#ad5e2e' },
  { id: 'palomino',      label: 'Golden Palomino',hex: '#cfa052' },
  { id: 'buckskin',      label: 'Buckskin',       hex: '#b88c4f' },
  { id: 'dun',           label: 'Red Dun',        hex: '#a97b54' },
  { id: 'grullo',        label: 'Blue Grullo',    hex: '#6c6864' },
  { id: 'black',         label: 'Jet Black',      hex: '#201d1c' },
  { id: 'smoky_black',   label: 'Smoky Seal',     hex: '#332924' },
  { id: 'dapple_gray',   label: 'Steel Gray',     hex: '#8c8d8f' },
  { id: 'silver_gray',   label: 'Silver Gray',    hex: '#b8b8b6' },
  { id: 'cremello',      label: 'Cream White',    hex: '#e4dac8' },
  { id: 'roan_red',      label: 'Strawberry Roan',hex: '#986353' }
];

export const HORSE_PATTERNS = [
  { id: 'solid',              label: 'Solid Coat' },
  { id: 'buckskin_points',    label: 'Dark Points' },
  { id: 'pinto_tobiano',      label: 'Pinto Tobiano' },
  { id: 'pinto_overo',        label: 'Paint Overo' },
  { id: 'appaloosa_blanket',  label: 'Appaloosa Blanket' },
  { id: 'appaloosa_leopard',  label: 'Leopard Spots' },
  { id: 'dapple',             label: 'Dappled' },
  { id: 'roan',               label: 'Frosted Roan' },
  { id: 'brindle',            label: 'Wild Brindle' }
];

export const HORSE_PATTERN_COLORS = [
  { id: 'snow_white',  label: 'Snow White',  hex: '#ede7dc' },
  { id: 'warm_cream',  label: 'Warm Cream',  hex: '#ddd0b8' },
  { id: 'silver_mist', label: 'Silver Mist', hex: '#c8c8c6' },
  { id: 'dark_soot',   label: 'Dark Soot',   hex: '#2b2420' },
  { id: 'chestnut_sp', label: 'Chestnut',    hex: '#7a391a' },
  { id: 'bay_sp',      label: 'Rich Bay',    hex: '#572d18' },
  { id: 'gold_sp',     label: 'Warm Gold',   hex: '#c6984c' },
  { id: 'slate_sp',    label: 'Slate Gray',  hex: '#5b5d61' }
];

export const HORSE_FACE_MARKINGS = [
  { id: 'none',      label: 'None' },
  { id: 'star',      label: 'Forehead Star' },
  { id: 'stripe',    label: 'Narrow Stripe' },
  { id: 'blaze',     label: 'Wide Blaze' },
  { id: 'bald_face', label: 'Bald Face' },
  { id: 'snip',      label: 'Muzzle Snip' }
];

export const HORSE_LEG_MARKINGS = [
  { id: 'none',        label: 'None' },
  { id: 'coronets',    label: 'Coronets' },
  { id: 'socks',       label: 'Four Socks' },
  { id: 'stockings',   label: 'High Stockings' },
  { id: 'hind_socks',  label: 'Hind Socks' },
  { id: 'front_socks', label: 'Front Socks' }
];

export const HORSE_MANE_STYLES = [
  { id: 'natural',       label: 'Natural Draped' },
  { id: 'long_wild',     label: 'Long Flowing' },
  { id: 'tousled',       label: 'Wild Mustang' },
  { id: 'short_roached', label: 'Short Roached' },
  { id: 'braided',       label: 'Braided Crest' }
];

export const HORSE_TAIL_STYLES = [
  { id: 'natural',      label: 'Natural Sweep' },
  { id: 'long_flowing', label: 'Long Flowing' },
  { id: 'short_bob',    label: 'Trail Bob' },
  { id: 'braided_dock', label: 'Braided Dock' }
];

export const HORSE_MANE_COLORS = [
  { id: 'jet_black',  label: 'Jet Black',   hex: '#191716' },
  { id: 'espresso',   label: 'Espresso',    hex: '#362318' },
  { id: 'chestnut',   label: 'Chestnut',    hex: '#6e361c' },
  { id: 'auburn',     label: 'Red Auburn',  hex: '#8a391e' },
  { id: 'flaxen',     label: 'Flaxen Cream',hex: '#dfd1b0' },
  { id: 'golden',     label: 'Honey Flax',  hex: '#cbb074' },
  { id: 'silver',     label: 'Silver White',hex: '#dbd9d4' },
  { id: 'steel_gray', label: 'Dapple Gray', hex: '#76777a' }
];

export const HORSE_EYE_COLORS = [
  { id: 'dark_brown',    label: 'Dark Brown',    left: '#2b1b12', right: '#2b1b12' },
  { id: 'warm_amber',    label: 'Warm Amber',    left: '#8d5620', right: '#8d5620' },
  { id: 'hazel',         label: 'Hazel',         left: '#6d6230', right: '#6d6230' },
  { id: 'ice_blue',      label: 'Blue Eyes',     left: '#6fa7cf', right: '#6fa7cf' },
  { id: 'heterochromia', label: 'Wall-Eye (Mix)',left: '#6fa7cf', right: '#2b1b12' }
];

export const HORSE_HOOF_COLORS = [
  { id: 'dark_slate', label: 'Dark Slate', hex: '#262322' },
  { id: 'warm_horn',  label: 'Warm Horn',  hex: '#574838' },
  { id: 'striped',    label: 'Sand Horn',  hex: '#7c6a53' },
  { id: 'pale_cream', label: 'Pale Ivory', hex: '#b3a389' }
];

// Single fixed starter saddle/bridle (upgraded tack to be sold at liveries in town)
export const STARTER_TACK = Object.freeze({
  preset: 'eastern_trail_saddle',
  label: 'Worn Trail Saddle & Bridle',
  leatherColor: '#4c2c18',
  leatherDark: '#331c0e',
  blanketColor: '#6f3228',
  blanketStripe: '#cfa663',
  metalColor: '#c2994c',
  bedrollColor: '#8d826e'
});

export const DEFAULT_HORSE_TRAITS = {
  name: 'Copper',
  buildPreset: 'quarter_horse',
  height: 1.56,       // Withers height in meters (1.42 .. 1.74)
  musculature: 1.04,  // 0.82 .. 1.24
  neckArch: 1.00,     // 0.78 .. 1.25
  headProfile: 'straight',
  legFeathering: 'none',

  coatColor: '#7c4422',
  pattern: 'buckskin_points',
  patternColor: '#2b2420',

  faceMarking: 'blaze',
  legMarkings: 'hind_socks',

  maneStyle: 'natural',
  tailStyle: 'natural',
  maneColor: '#191716',

  eyeColor: 'dark_brown',
  hoofColor: 'dark_slate',

  speedMult: 1.06,
  maxStamina: 100,
  isOwned: true,
  ownerId: 'player',

  tack: { ...STARTER_TACK }
};

export const HORSE_PRESETS = [
  {
    id: 'bay_quarter',
    label: 'Bay Trail',
    traits: {
      name: 'Copper',
      buildPreset: 'quarter_horse',
      height: 1.56, musculature: 1.06, neckArch: 1.00, headProfile: 'straight', legFeathering: 'none',
      coatColor: '#7c4422', pattern: 'buckskin_points', patternColor: '#2b2420',
      faceMarking: 'blaze', legMarkings: 'hind_socks',
      maneStyle: 'natural', tailStyle: 'natural', maneColor: '#191716',
      eyeColor: 'dark_brown', hoofColor: 'dark_slate'
    }
  },
  {
    id: 'paint_tobiano',
    label: 'Paint Pinto',
    traits: {
      name: 'Maverick',
      buildPreset: 'mustang',
      height: 1.51, musculature: 0.98, neckArch: 0.96, headProfile: 'straight', legFeathering: 'none',
      coatColor: '#944a24', pattern: 'pinto_tobiano', patternColor: '#ede7dc',
      faceMarking: 'bald_face', legMarkings: 'stockings',
      maneStyle: 'tousled', tailStyle: 'natural', maneColor: '#ede7dc',
      eyeColor: 'heterochromia', hoofColor: 'warm_horn'
    }
  },
  {
    id: 'golden_palomino',
    label: 'Palomino',
    traits: {
      name: 'Sundance',
      buildPreset: 'warmblood',
      height: 1.63, musculature: 1.00, neckArch: 1.16, headProfile: 'dished', legFeathering: 'none',
      coatColor: '#cfa052', pattern: 'solid', patternColor: '#ede7dc',
      faceMarking: 'stripe', legMarkings: 'socks',
      maneStyle: 'long_wild', tailStyle: 'long_flowing', maneColor: '#dfd1b0',
      eyeColor: 'warm_amber', hoofColor: 'pale_cream'
    }
  },
  {
    id: 'leopard_appaloosa',
    label: 'Appaloosa',
    traits: {
      name: 'Juniper',
      buildPreset: 'mustang',
      height: 1.53, musculature: 1.00, neckArch: 1.02, headProfile: 'straight', legFeathering: 'none',
      coatColor: '#e4dac8', pattern: 'appaloosa_leopard', patternColor: '#462617',
      faceMarking: 'none', legMarkings: 'none',
      maneStyle: 'short_roached', tailStyle: 'natural', maneColor: '#362318',
      eyeColor: 'hazel', hoofColor: 'striped'
    }
  },
  {
    id: 'dapple_gray',
    label: 'Dapple Gray',
    traits: {
      name: 'Silver',
      buildPreset: 'thoroughbred',
      height: 1.66, musculature: 0.88, neckArch: 1.12, headProfile: 'dished', legFeathering: 'none',
      coatColor: '#8c8d8f', pattern: 'dapple', patternColor: '#ede7dc',
      faceMarking: 'star', legMarkings: 'coronets',
      maneStyle: 'natural', tailStyle: 'long_flowing', maneColor: '#dbd9d4',
      eyeColor: 'dark_brown', hoofColor: 'dark_slate'
    }
  },
  {
    id: 'midnight_black',
    label: 'Midnight',
    traits: {
      name: 'Cinder',
      buildPreset: 'morgan',
      height: 1.58, musculature: 1.04, neckArch: 1.20, headProfile: 'dished', legFeathering: 'light',
      coatColor: '#201d1c', pattern: 'solid', patternColor: '#ede7dc',
      faceMarking: 'star', legMarkings: 'none',
      maneStyle: 'long_wild', tailStyle: 'long_flowing', maneColor: '#191716',
      eyeColor: 'dark_brown', hoofColor: 'dark_slate'
    }
  },
  {
    id: 'blanket_buckskin',
    label: 'Buckskin',
    traits: {
      name: 'Dusty',
      buildPreset: 'quarter_horse',
      height: 1.55, musculature: 1.06, neckArch: 0.96, headProfile: 'straight', legFeathering: 'none',
      coatColor: '#b88c4f', pattern: 'buckskin_points', patternColor: '#2b2420',
      faceMarking: 'snip', legMarkings: 'none',
      maneStyle: 'tousled', tailStyle: 'short_bob', maneColor: '#191716',
      eyeColor: 'warm_amber', hoofColor: 'dark_slate'
    }
  },
  {
    id: 'highland_draft',
    label: 'Heavy Draft',
    traits: {
      name: 'Bramble',
      buildPreset: 'draft',
      height: 1.72, musculature: 1.22, neckArch: 1.14, headProfile: 'roman', legFeathering: 'heavy',
      coatColor: '#6d2a18', pattern: 'roan', patternColor: '#ddd0b8',
      faceMarking: 'blaze', legMarkings: 'stockings',
      maneStyle: 'braided', tailStyle: 'braided_dock', maneColor: '#362318',
      eyeColor: 'dark_brown', hoofColor: 'warm_horn'
    }
  }
];

const HORSE_NAMES = [
  'Copper', 'Cinder', 'Dusty', 'Sundance', 'Maverick', 'Bramble', 'Juniper', 'Blackjack',
  'Clementine', 'Willow', 'Buckshot', 'Silver', 'Roanoke', 'Tumbleweed', 'Dakota', 'Sage',
  'Hickory', 'Briar', 'Comet', 'Outlaw', 'Bandit', 'Maple', 'Clover', 'Smokey', 'Kestrel'
];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

function isValidHex(str) {
  return typeof str === 'string' && /^#[0-9a-fA-F]{6}$/.test(str);
}

export function generateHorseName() {
  return pick(HORSE_NAMES);
}

/**
 * Formats horse withers height in traditional equestrian hands (1 hand = 4 inches = 10.16 cm).
 */
export function formatHorseHands(meters) {
  const totalInches = Math.round(meters / 0.0254);
  const hands = Math.floor(totalInches / 4);
  const remInches = totalInches % 4;
  return `${hands}.${remInches} hh`;
}

export function sanitizeHorseTraits(raw = {}) {
  const d = DEFAULT_HORSE_TRAITS;
  const hasId = (list, val, fallback) => (list.some((item) => item.id === val) ? val : fallback);
  const buildPreset = hasId(HORSE_BUILD_PRESETS, raw.buildPreset, d.buildPreset);
  const baseStats = getBreedStats(buildPreset, { randomize: false });

  return {
    name: typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim().slice(0, 24) : d.name,
    buildPreset,
    height: Math.round(clamp(raw.height ?? d.height, 1.42, 1.74) * 100) / 100,
    musculature: clamp(raw.musculature ?? d.musculature, 0.82, 1.24),
    neckArch: clamp(raw.neckArch ?? d.neckArch, 0.78, 1.25),
    headProfile: hasId(HORSE_HEAD_PROFILES, raw.headProfile, d.headProfile),
    legFeathering: hasId(HORSE_FEATHERING_OPTIONS, raw.legFeathering, d.legFeathering),

    coatColor: isValidHex(raw.coatColor) ? raw.coatColor : d.coatColor,
    pattern: hasId(HORSE_PATTERNS, raw.pattern, d.pattern),
    patternColor: isValidHex(raw.patternColor) ? raw.patternColor : d.patternColor,

    faceMarking: hasId(HORSE_FACE_MARKINGS, raw.faceMarking, d.faceMarking),
    legMarkings: hasId(HORSE_LEG_MARKINGS, raw.legMarkings, d.legMarkings),

    maneStyle: hasId(HORSE_MANE_STYLES, raw.maneStyle, d.maneStyle),
    tailStyle: hasId(HORSE_TAIL_STYLES, raw.tailStyle, d.tailStyle),
    maneColor: isValidHex(raw.maneColor) ? raw.maneColor : d.maneColor,

    eyeColor: hasId(HORSE_EYE_COLORS, raw.eyeColor, d.eyeColor),
    hoofColor: hasId(HORSE_HOOF_COLORS, raw.hoofColor, d.hoofColor),

    speedMult: Math.round(clamp(raw.speedMult ?? baseStats.speedMult, 0.65, 1.38) * 100) / 100,
    maxStamina: Math.round(clamp(raw.maxStamina ?? baseStats.maxStamina, 55, 180)),
    isOwned: raw.isOwned !== undefined ? Boolean(raw.isOwned) : true,
    ownerId: raw.ownerId !== undefined ? raw.ownerId : 'player',

    tack: { ...STARTER_TACK, ...(raw.tack || {}) }
  };
}

export function randomizeHorseTraits(scope = 'all', baseTraits = DEFAULT_HORSE_TRAITS) {
  const next = sanitizeHorseTraits(baseTraits);
  const randRange = (min, max) => min + Math.random() * (max - min);

  if (scope === 'all' || scope === 'shape') {
    const bp = pick(HORSE_BUILD_PRESETS);
    next.name = generateHorseName();
    next.buildPreset = bp.id;
    next.height = Math.round(clamp(bp.height + randRange(-0.06, 0.06), 1.42, 1.74) * 100) / 100;
    next.musculature = clamp(bp.musculature + randRange(-0.08, 0.08), 0.82, 1.24);
    next.neckArch = clamp(bp.neckArch + randRange(-0.10, 0.10), 0.78, 1.25);
    next.headProfile = pick(HORSE_HEAD_PROFILES).id;
    next.legFeathering = bp.id === 'draft' ? 'heavy' : (Math.random() < 0.22 ? 'light' : 'none');
  }

  if (scope === 'all' || scope === 'coat') {
    next.coatColor = pick(HORSE_COAT_COLORS).hex;
    next.pattern = pick(HORSE_PATTERNS).id;
    next.patternColor = pick(HORSE_PATTERN_COLORS).hex;
  }

  if (scope === 'all' || scope === 'markings') {
    next.faceMarking = pick(HORSE_FACE_MARKINGS).id;
    next.legMarkings = pick(HORSE_LEG_MARKINGS).id;
  }

  if (scope === 'all' || scope === 'mane') {
    next.maneStyle = pick(HORSE_MANE_STYLES).id;
    next.tailStyle = pick(HORSE_TAIL_STYLES).id;
    next.maneColor = pick(HORSE_MANE_COLORS).hex;
    next.eyeColor = Math.random() < 0.72 ? 'dark_brown' : pick(HORSE_EYE_COLORS).id;
    next.hoofColor = pick(HORSE_HOOF_COLORS).id;
  }

  return sanitizeHorseTraits(next);
}

export function describeHorseAppearance(traits) {
  const t = sanitizeHorseTraits(traits);
  const buildObj = HORSE_BUILD_PRESETS.find((b) => b.id === t.buildPreset);
  const coatObj = HORSE_COAT_COLORS.find((c) => c.hex.toLowerCase() === t.coatColor.toLowerCase());
  const patObj = HORSE_PATTERNS.find((p) => p.id === t.pattern);
  const faceObj = HORSE_FACE_MARKINGS.find((f) => f.id === t.faceMarking);

  const sizeWord = t.height >= 1.66 ? 'Tall' : t.height <= 1.48 ? 'Compact' : 'Balanced';
  const coatLabel = coatObj ? coatObj.label.toLowerCase() : 'custom-coated';
  const breedLabel = buildObj ? buildObj.label.toLowerCase() : 'frontier mount';

  const bits = [`${sizeWord} ${coatLabel} ${breedLabel}`];
  if (t.pattern !== 'solid' && patObj) bits.push(patObj.label.toLowerCase());
  if (t.faceMarking !== 'none' && faceObj) bits.push(faceObj.label.toLowerCase());
  return bits.join(' · ');
}
