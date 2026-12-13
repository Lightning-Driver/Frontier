// Individual Animal Variation Schema: Wild Plains Buffalo, Longhorn Cattle (Wild/Branded),
// and Wild Horses — including Gender (for organic breeding), Coat/Shape Diversity, and
// Individual Behavioral Temperament (Skittishness, Boldness, Aggression).

import {
  DEFAULT_HORSE_TRAITS,
  HORSE_COAT_COLORS,
  HORSE_PATTERNS,
  HORSE_PATTERN_COLORS,
  getBreedStats,
  sanitizeHorseTraits
} from '../character/horseSchema.js';

export const ANIMAL_SPECIES = Object.freeze({
  BUFFALO: 'buffalo',
  LONGHORN: 'longhorn',
  WILD_HORSE: 'wild_horse'
});

export const CATTLE_COATS = Object.freeze([
  { id: 'russet_red',         label: 'Russet Red',       baseHex: '#7e371f', patchHex: '#d9ccb6', pattern: 'solid' },
  { id: 'hereford_whiteface', label: 'White-Face Red',   baseHex: '#7c321b', patchHex: '#eee6d8', pattern: 'whiteface' },
  { id: 'spotted_piebald',    label: 'Piebald Longhorn', baseHex: '#ece3d2', patchHex: '#592e1b', pattern: 'piebald' },
  { id: 'black_piebald',      label: 'Black-Spotted',    baseHex: '#e6dfd1', patchHex: '#221f1e', pattern: 'piebald' },
  { id: 'black_angus',        label: 'Jet Black',        baseHex: '#242120', patchHex: '#3b3430', pattern: 'solid' },
  { id: 'speckled_roan',      label: 'Speckled Roan',    baseHex: '#8d5b44', patchHex: '#ddd2c1', pattern: 'roan' },
  { id: 'brindle_brown',      label: 'Brindle Longhorn', baseHex: '#6c4226', patchHex: '#352013', pattern: 'brindle' },
  { id: 'dun_buckskin',       label: 'Prairie Dun',      baseHex: '#b38956', patchHex: '#4b331d', pattern: 'dun' },
  { id: 'cream_charolais',    label: 'Cream White',      baseHex: '#dfd3bc', patchHex: '#bfa989', pattern: 'solid' },
  { id: 'mahogany_dark',      label: 'Dark Mahogany',    baseHex: '#462216', patchHex: '#25130d', pattern: 'solid' }
]);

export const BUFFALO_COATS = Object.freeze([
  { id: 'plains_umber',   label: 'Dark Umber Bison',  baseHex: '#3b2619', maneHex: '#24170f' },
  { id: 'espresso_shag',  label: 'Shaggy Espresso',   baseHex: '#2d1e15', maneHex: '#1b120c' },
  { id: 'cinnamon_bull',  label: 'Cinnamon Bison',    baseHex: '#583721', maneHex: '#342014' },
  { id: 'weathered_dun',  label: 'Dusty Plains Bison',baseHex: '#4d3625', maneHex: '#2a1d14' }
]);

export const BRAND_LABELS = Object.freeze({
  player: 'Your Brand (★)',
  broken_spur: 'Broken Spur Ranch',
  prairie_crossing: 'Prairie Crossing Stock',
  redwater: 'Redwater Cattle Co.',
  borderlands: 'Borderlands Drovers'
});

const WILD_HORSE_NAMES = [
  'Prairie Wind', 'Red Mesa', 'Canyon Ghost', 'Dust Devil', 'Sage Runner',
  'Thunder', 'Silver Creek', 'Bramble', 'Ironhoof', 'Sunburst', 'Smoky',
  'Coyote', 'Pecos', 'Juniper', 'Painted Sky', 'Mustang Joe', 'Dakota', 'Blaze'
];

function createSeededRng(seed) {
  let s = (seed >>> 0) || 18651;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Generates a unique, persistent individual animal record with visual morphs,
 * gender (enabling natural breeding when male + female coexist), and individual temperament.
 */
export function createAnimalRecord(species, {
  id = 1,
  seed = 1865,
  gender = null,
  brand = null,
  isCalf = false
} = {}) {
  const r = createSeededRng((seed ^ Math.imul(id, 2654435761)) >>> 0);

  if (species === ANIMAL_SPECIES.WILD_HORSE) {
    const resolvedGender = gender || (r() < 0.34 ? 'stallion' : 'mare');
    const breedRoll = r();
    const buildPreset = breedRoll < 0.64 ? 'mustang' : (breedRoll < 0.88 ? 'quarter_horse' : (breedRoll < 0.96 ? 'morgan' : 'thoroughbred'));
    const stats = getBreedStats(buildPreset, { randomize: true, seed: (seed ^ (id * 7919)) >>> 0 });
    const coat = HORSE_COAT_COLORS[Math.floor(r() * HORSE_COAT_COLORS.length)];
    const pattern = r() < 0.52 ? HORSE_PATTERNS[Math.floor(r() * HORSE_PATTERNS.length)] : HORSE_PATTERNS[0];
    const patColor = HORSE_PATTERN_COLORS[Math.floor(r() * HORSE_PATTERN_COLORS.length)];
    const name = WILD_HORSE_NAMES[(id + Math.floor(r() * WILD_HORSE_NAMES.length)) % WILD_HORSE_NAMES.length];

    const horseTraits = sanitizeHorseTraits({
      ...DEFAULT_HORSE_TRAITS,
      name,
      buildPreset,
      coatColor: coat.hex,
      pattern: pattern.id,
      patternColor: patColor.hex,
      maneStyle: 'wild_long',
      tailStyle: 'long_flowing',
      saddleStyle: 'none',
      bridleStyle: 'none',
      blanketStyle: 'none',
      saddlebagStyle: 'none',
      speedMult: stats.speedMult,
      maxStamina: stats.maxStamina,
      isOwned: false,
      ownerId: null
    });

    const skittishness = clamp(0.48 + r() * 0.44 - (resolvedGender === 'stallion' ? 0.10 : 0), 0.2, 0.96);
    const boldness = clamp(0.32 + r() * 0.56 + (resolvedGender === 'stallion' ? 0.14 : 0), 0.15, 0.95);
    const spirit = clamp(0.35 + r() * 0.55 + (buildPreset === 'thoroughbred' ? 0.12 : 0), 0.25, 0.95);

    return {
      id,
      seed,
      species: ANIMAL_SPECIES.WILD_HORSE,
      gender: resolvedGender, // 'stallion' | 'mare'
      brand: null,
      scale: isCalf ? 0.72 : (0.94 + r() * 0.12),
      skittishness,
      boldness,
      aggression: clamp(0.10 + r() * 0.28 + (resolvedGender === 'stallion' ? 0.12 : 0), 0.05, 0.55),
      spirit,
      maxHp: 95,
      hp: 95,
      dead: false,
      harvested: false,
      horseTraits,
      breedLabel: stats.breedLabel,
      marketPrice: stats.price
    };
  }

  if (species === ANIMAL_SPECIES.BUFFALO) {
    const resolvedGender = gender || (r() < 0.42 ? 'bull' : 'cow');
    const isBull = resolvedGender === 'bull';
    const coat = BUFFALO_COATS[Math.floor(r() * BUFFALO_COATS.length)];
    const scale = isCalf ? 0.62 : (isBull ? (1.06 + r() * 0.16) : (0.90 + r() * 0.12));
    const skittishness = clamp((isBull ? 0.30 : 0.45) + r() * 0.46, 0.15, 0.95);
    const boldness = clamp((isBull ? 0.52 : 0.32) + r() * 0.42, 0.15, 0.96);
    const aggression = clamp((isBull ? 0.48 : 0.20) + r() * 0.46, 0.08, 0.96);

    return {
      id,
      seed,
      species: ANIMAL_SPECIES.BUFFALO,
      gender: resolvedGender,
      brand: null, // Wild plains buffalo are never ranch-branded
      coatId: coat.id,
      coatLabel: coat.label,
      baseHex: coat.baseHex,
      maneHex: coat.maneHex,
      patchHex: coat.maneHex,
      pattern: 'solid',
      scale,
      humpSize: isBull ? (1.16 + r() * 0.18) : (0.86 + r() * 0.14),
      hornSpan: isBull ? (1.05 + r() * 0.22) : (0.78 + r() * 0.16),
      skittishness,
      boldness,
      aggression,
      maxHp: Math.round(140 * scale),
      hp: Math.round(140 * scale),
      dead: false,
      harvested: false,
      marketPrice: 0
    };
  }

  // Default: LONGHORN CATTLE (rich color, horn, gender & temperament variety!)
  const gRoll = r();
  const resolvedGender = gender || (gRoll < 0.28 ? 'bull' : (gRoll < 0.78 ? 'cow' : 'steer'));
  const isBull = resolvedGender === 'bull';
  const isCow = resolvedGender === 'cow';
  const coat = CATTLE_COATS[Math.floor(r() * CATTLE_COATS.length)];
  const scale = isCalf ? 0.58 : (isBull ? (1.05 + r() * 0.14) : isCow ? (0.88 + r() * 0.11) : (0.96 + r() * 0.12));
  const hornSpan = isCalf ? 0.25 : (isBull ? (1.08 + r() * 0.34) : isCow ? (0.76 + r() * 0.26) : (1.15 + r() * 0.40));

  // Individual personality: some are calm, some skittish, some bold runners, some ornery chargers!
  const skittishness = clamp((isCow ? 0.38 : 0.26) + r() * 0.56, 0.12, 0.95);
  const boldness = clamp((isBull ? 0.48 : 0.24) + r() * 0.58, 0.12, 0.96);
  const aggression = clamp((isBull ? 0.44 : 0.08) + r() * 0.48, 0.05, 0.94);

  return {
    id,
    seed,
    species: ANIMAL_SPECIES.LONGHORN,
    gender: resolvedGender, // 'bull' | 'cow' | 'steer'
    brand,
    coatId: coat.id,
    coatLabel: coat.label,
    baseHex: coat.baseHex,
    patchHex: coat.patchHex,
    maneHex: coat.baseHex,
    pattern: coat.pattern,
    scale,
    humpSize: isBull ? (1.14 + r() * 0.18) : (0.78 + r() * 0.12),
    hornSpan,
    skittishness,
    boldness,
    aggression,
    maxHp: Math.round(105 * scale),
    hp: Math.round(105 * scale),
    dead: false,
    harvested: false,
    marketPrice: Math.round((isBull ? 26 : isCow ? 22 : 24) * scale)
  };
}

export function getTemperamentTag(rec) {
  if (!rec) return 'Steady';
  if (rec.aggression >= 0.68) return 'Ornery';
  if (rec.skittishness >= 0.72) return 'Skittish';
  if (rec.boldness >= 0.72) return 'Bold';
  if (rec.skittishness <= 0.32 && rec.aggression <= 0.30) return 'Docile';
  return 'Steady';
}

export function describeAnimal(rec) {
  if (!rec) return 'Wild Animal';
  const temp = getTemperamentTag(rec);
  if (rec.species === ANIMAL_SPECIES.WILD_HORSE) {
    const g = rec.gender === 'stallion' ? 'Stallion' : 'Mare';
    return `${temp} Wild ${rec.breedLabel || 'Mustang'} ${g}`;
  }
  if (rec.species === ANIMAL_SPECIES.BUFFALO) {
    const g = rec.gender === 'bull' ? 'Bull' : 'Cow';
    return `${temp} Plains Buffalo ${g}`;
  }
  const g = rec.gender === 'bull' ? 'Bull' : (rec.gender === 'cow' ? 'Cow' : 'Steer');
  const brandTxt = rec.brand ? (BRAND_LABELS[rec.brand] || rec.brand) : 'Unbranded Maverick';
  return `${temp} ${rec.coatLabel || 'Longhorn'} ${g} (${brandTxt})`;
}
