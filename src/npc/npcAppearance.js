// Deterministic 1865 NPC Appearance, Body Build, Role-Based Clothing & Horse Generator
// Turns any NPC ID's (seed, socialProfile) into full `characterSchema` + `clothingSchema` + `horseSchema`
// traits so the same NPC ID looks 100% consistent across town visits, migrations, and Witness Descriptions!

import {
  BEARD_STYLES,
  BUILD_PRESETS,
  EXPRESSION_OPTIONS,
  EYEBROW_STYLES,
  EYE_COLORS,
  EYE_SHAPES,
  FACE_SHAPES,
  HAIR_COLORS,
  NOSE_STYLES,
  POSTURE_OPTIONS,
  SKIN_TONES,
  sanitizeCharacterTraits
} from '../character/characterSchema.js';
import {
  ACCENT_PALETTE,
  CLOTH_PALETTE_MAIN,
  LEATHER_PALETTE,
  STARTER_OUTFIT,
  sanitizeOutfit
} from '../character/clothingSchema.js';
import {
  HORSE_BUILD_PRESETS,
  HORSE_COAT_COLORS,
  HORSE_EYE_COLORS,
  HORSE_FACE_MARKINGS,
  HORSE_HEAD_PROFILES,
  HORSE_HOOF_COLORS,
  HORSE_LEG_MARKINGS,
  HORSE_MANE_COLORS,
  HORSE_MANE_STYLES,
  HORSE_PATTERNS,
  HORSE_PATTERN_COLORS,
  HORSE_TAIL_STYLES,
  getBreedStats,
  sanitizeHorseTraits
} from '../character/horseSchema.js';
import { createSeededRng } from './npcRegistry.js';
import { NPC_JOB } from './npcSocial.js';

function pick(r, arr) {
  return arr[Math.floor(r() * arr.length)];
}

function range(r, lo, hi) {
  return lo + r() * (hi - lo);
}

const MASC_HAIR = ['buzz', 'short_part', 'slicked_back', 'messy_shag', 'curly_crop', 'afro_short', 'receding_side', 'ponytail_low'];
const FEM_HAIR = ['shoulder_waves', 'long_straight', 'ponytail_low', 'ponytail_high', 'frontier_bun', 'twin_braids', 'single_braid', 'curly_crop', 'afro_short', 'locs_shoulder'];
const NATIVE_HAIR_MASC = ['long_straight', 'single_braid', 'twin_braids', 'ponytail_low', 'mohawk_crest'];
const NATIVE_HAIR_FEM = ['long_straight', 'twin_braids', 'single_braid', 'ponytail_low'];

const SKIN_NATIVE = ['#bd855b', '#ad6f4b', '#9e6844', '#8e5938', '#c79367'];
const HAIR_NATIVE = ['#191716', '#2c2927', '#3d281c'];

const PALETTE_EARTH = ['#dfd3bc', '#c9ab80', '#b8854e', '#6d7c5f', '#5e3b24', '#362319', '#847b70', '#486075', '#943c2c'];
const PALETTE_FORMAL = ['#1c1b1d', '#333336', '#23324a', '#541e27', '#362319', '#2e4c3b', '#486075'];
const PALETTE_SHIRT_LIGHT = ['#dfd3bc', '#e8dfcd', '#c9ab80', '#847b70', '#486075', '#943c2c', '#6d7c5f'];
const PALETTE_PANTS_DARK = ['#362319', '#333336', '#1c1b1d', '#344760', '#5e3b24', '#486075', '#23324a'];

function generateOutfitForJob(r, profile) {
  const job = profile.job;
  const fem = profile.gender === 'feminine';
  const leather = () => pick(r, LEATHER_PALETTE).hex;
  const accent = () => pick(r, ACCENT_PALETTE).hex;
  const earth = () => pick(r, PALETTE_EARTH);
  const formal = () => pick(r, PALETTE_FORMAL);
  const lightShirt = () => pick(r, PALETTE_SHIRT_LIGHT);
  const darkPants = () => pick(r, PALETTE_PANTS_DARK);

  const o = {
    ...STARTER_OUTFIT,
    preset: 'custom',
    hatColor: leather(),
    accentColor: accent(),
    shirtColor: lightShirt(),
    shirtTrimColor: '#bfb096',
    vestColor: formal(),
    coatColor: earth(),
    gloveColor: leather(),
    beltColor: leather(),
    buckleColor: r() < 0.7 ? '#c49b52' : '#9aa0a6',
    pantsColor: darkPants(),
    chapsColor: leather(),
    bootColor: leather()
  };

  if (profile.isNative || job.startsWith('tribal_')) {
    o.hat = r() < 0.58 ? 'headband' : 'none';
    o.hatColor = accent();
    o.eyewear = 'none';
    o.neckwear = r() < 0.45 ? 'bolo_tie' : 'none';
    o.shirt = r() < 0.65 ? 'fringe_buckskin' : 'tunic_frontier';
    o.shirtColor = pick(r, ['#b8854e', '#c9ab80', '#943c2c', '#dfd3bc']);
    o.vest = r() < 0.35 ? 'leather_vest' : 'none';
    o.vestColor = pick(r, ['#854626', '#5c331c', '#b37a46']);
    o.coat = job === NPC_JOB.TRIBAL_ELDER ? 'shawl_wrap' : (r() < 0.25 ? 'buckskin_coat' : 'none');
    o.coatColor = pick(r, ['#943c2c', '#b8854e', '#c38b3c', '#2f8280']);
    o.gloves = r() < 0.55 ? 'leather_bracers' : 'none';
    o.belt = r() < 0.45 ? 'sash_vaquero' : 'plain_belt';
    o.pants = fem && r() < 0.5 ? 'riding_skirt' : 'buckskin_leggings';
    o.pantsColor = pick(r, ['#b8854e', '#854626', '#5e3b24', '#c9ab80']);
    o.boots = 'moccasins';
    o.bootColor = pick(r, ['#b37a46', '#854626', '#5c331c']);
    return sanitizeOutfit(o);
  }

  switch (job) {
    case NPC_JOB.BANKER:
      o.hat = fem ? (r() < 0.5 ? 'boater' : 'none') : (r() < 0.65 ? 'top_hat' : 'bowler');
      o.hatColor = '#1c1b1d';
      o.eyewear = r() < 0.55 ? (r() < 0.65 ? 'round_specs' : 'monocle') : 'none';
      o.neckwear = r() < 0.65 ? 'cravat' : 'bow_tie';
      o.shirt = 'button_dress';
      o.shirtColor = '#e8dfcd';
      o.vest = r() < 0.6 ? 'double_breasted' : 'tailored_vest';
      o.vestColor = pick(r, ['#541e27', '#23324a', '#333336', '#2e4c3b']);
      o.coat = r() < 0.6 ? 'frock_coat' : 'tailcoat';
      o.coatColor = pick(r, ['#1c1b1d', '#333336', '#23324a']);
      o.pants = fem ? 'pioneer_skirt' : 'striped_trousers';
      o.boots = 'lace_brogans';
      break;

    case NPC_JOB.TAILOR:
      o.hat = r() < 0.35 ? 'bowler' : 'none';
      o.eyewear = r() < 0.5 ? 'round_specs' : 'none';
      o.neckwear = r() < 0.6 ? 'bow_tie' : 'cravat';
      o.shirt = fem ? 'pioneer_blouse' : 'button_dress';
      o.shirtColor = '#e8dfcd';
      o.vest = fem ? 'corset_bodice' : 'tailored_vest';
      o.vestColor = pick(r, ['#541e27', '#2e4c3b', '#486075', '#5e3b24']);
      o.coat = r() < 0.35 ? 'frock_coat' : 'none';
      o.pants = fem ? 'pioneer_skirt' : 'striped_trousers';
      o.boots = 'lace_brogans';
      break;

    case NPC_JOB.BARTENDER:
      o.hat = 'none';
      o.neckwear = r() < 0.72 ? 'bow_tie' : 'none';
      o.shirt = 'striped_saloon';
      o.shirtColor = pick(r, ['#e8dfcd', '#dfd3bc', '#c9ab80']);
      o.vest = r() < 0.6 ? 'tailored_vest' : 'double_breasted';
      o.vestColor = pick(r, ['#782226', '#541e27', '#1c1b1d', '#333336']);
      o.belt = 'suspenders';
      o.pants = fem ? 'riding_skirt' : 'striped_trousers';
      o.boots = 'lace_brogans';
      break;

    case NPC_JOB.MARSHAL:
      o.hat = pick(r, ['cattleman', 'cavalry_slouch', 'pinch_front', 'gambler']);
      o.hatColor = pick(r, ['#1c1b1d', '#362319', '#472f1e']);
      o.neckwear = 'sheriff_medallion';
      o.shirt = pick(r, ['button_dress', 'bib_front', 'eastern_henley']);
      o.vest = r() < 0.75 ? 'tailored_vest' : 'leather_vest';
      o.coat = r() < 0.65 ? (r() < 0.6 ? 'duster_coat' : 'frock_coat') : 'none';
      o.coatColor = pick(r, ['#1c1b1d', '#362319', '#333336', '#5e3b24']);
      o.gloves = r() < 0.5 ? 'riding_gloves' : 'none';
      o.belt = r() < 0.55 ? 'gunbelt_single' : 'gunbelt_dual';
      o.pants = fem ? 'riding_skirt' : pick(r, ['frontier_trousers', 'cavalry_breeches', 'denim_work']);
      o.boots = r() < 0.5 ? 'cowboy_spurs' : 'cavalry_boots';
      break;

    case NPC_JOB.BLACKSMITH:
    case NPC_JOB.FOUNDRY_WORKER:
      o.hat = r() < 0.4 ? 'flat_cap' : 'none';
      o.shirt = pick(r, ['eastern_henley', 'sleeveless_trail', 'union_suit', 'plaid_flannel']);
      o.shirtColor = pick(r, ['#847b70', '#dfd3bc', '#5e3b24', '#486075']);
      o.vest = r() < 0.7 ? 'leather_vest' : 'none';
      o.vestColor = pick(r, ['#472f1e', '#2f2118', '#5c331c']);
      o.gloves = r() < 0.65 ? 'leather_bracers' : 'fingerless_gloves';
      o.belt = r() < 0.5 ? 'suspenders' : 'plain_belt';
      o.pants = 'denim_work';
      o.boots = 'miner_boots';
      break;

    case NPC_JOB.DOCKWORKER:
    case NPC_JOB.STABLEHAND:
      o.hat = pick(r, ['flat_cap', 'flat_cap', 'boater', 'none']);
      o.neckwear = r() < 0.45 ? 'scarf_trail' : (r() < 0.5 ? 'bandana_neck' : 'none');
      o.shirt = pick(r, ['plaid_flannel', 'eastern_henley', 'union_suit']);
      o.vest = r() < 0.45 ? 'quilted_vest' : 'none';
      o.coat = r() < 0.25 ? 'ranch_jacket' : 'none';
      o.belt = r() < 0.5 ? 'suspenders' : 'plain_belt';
      o.pants = pick(r, ['denim_work', 'frontier_trousers']);
      o.boots = 'ankle_boots';
      break;

    case NPC_JOB.STATIONMASTER:
      o.hat = pick(r, ['kepi', 'bowler', 'flat_cap']);
      o.hatColor = '#23324a';
      o.eyewear = r() < 0.45 ? 'round_specs' : 'none';
      o.neckwear = 'bow_tie';
      o.shirt = 'button_dress';
      o.vest = 'tailored_vest';
      o.coat = r() < 0.7 ? 'cavalry_coat' : 'frock_coat';
      o.coatColor = '#23324a';
      o.pants = 'striped_trousers';
      o.boots = 'lace_brogans';
      break;

    case NPC_JOB.COWBOY:
      o.hat = pick(r, ['cattleman', 'cattleman', 'sombrero', 'pinch_front']);
      o.neckwear = 'bandana_neck';
      o.shirt = pick(r, ['plaid_flannel', 'eastern_henley', 'bib_front']);
      o.vest = r() < 0.6 ? 'leather_vest' : 'sheepskin_vest';
      o.coat = r() < 0.3 ? 'ranch_jacket' : 'none';
      o.gloves = r() < 0.55 ? 'gauntlet_gloves' : 'riding_gloves';
      o.belt = 'gunbelt_single';
      o.pants = r() < 0.65 ? 'leather_chaps' : (r() < 0.5 ? 'woolly_chaps' : 'denim_work');
      o.boots = 'cowboy_spurs';
      break;

    case NPC_JOB.MINER:
      o.hat = pick(r, ['tricorn_trapper', 'cavalry_slouch', 'flat_cap', 'coonskin', 'none']);
      o.neckwear = r() < 0.5 ? 'bandana_neck' : 'scarf_trail';
      o.shirt = pick(r, ['plaid_flannel', 'union_suit', 'eastern_henley']);
      o.vest = pick(r, ['sheepskin_vest', 'quilted_vest', 'leather_vest', 'none']);
      o.coat = r() < 0.35 ? 'shearling_coat' : 'none';
      o.belt = 'suspenders';
      o.pants = pick(r, ['denim_work', 'frontier_trousers']);
      o.boots = 'miner_boots';
      break;

    case NPC_JOB.OUTLAW:
      o.hat = pick(r, ['pinch_front', 'cattleman', 'sombrero', 'gambler']);
      o.hatColor = pick(r, ['#1c1b1d', '#2f2118', '#333336']);
      o.eyewear = r() < 0.38 ? 'bandana_mask' : (r() < 0.14 ? 'eyepatch_left' : 'none');
      o.neckwear = o.eyewear === 'bandana_mask' ? 'none' : 'bandana_neck';
      o.shirt = pick(r, ['eastern_henley', 'plaid_flannel', 'bib_front']);
      o.vest = r() < 0.5 ? 'leather_vest' : 'none';
      o.coat = pick(r, ['duster_coat', 'frontier_poncho', 'cape_drifter', 'ranch_jacket', 'none']);
      o.coatColor = pick(r, ['#1c1b1d', '#362319', '#541e27', '#333336', '#943c2c']);
      o.gloves = r() < 0.6 ? 'fingerless_gloves' : 'riding_gloves';
      o.belt = pick(r, ['gunbelt_dual', 'gunbelt_bandolier', 'bandolier', 'gunbelt_single']);
      o.pants = pick(r, ['leather_chaps', 'denim_work', 'frontier_trousers']);
      o.boots = 'cowboy_spurs';
      break;

    case NPC_JOB.CARAVAN_GUARD:
    case NPC_JOB.TEAMSTER:
      o.hat = pick(r, ['cattleman', 'pinch_front', 'cavalry_slouch', 'tricorn_trapper']);
      o.neckwear = r() < 0.6 ? 'bandana_neck' : 'scarf_trail';
      o.shirt = pick(r, ['plaid_flannel', 'eastern_henley', 'bib_front']);
      o.vest = r() < 0.55 ? 'leather_vest' : 'sheepskin_vest';
      o.coat = r() < 0.55 ? pick(r, ['duster_coat', 'ranch_jacket', 'buckskin_coat', 'frontier_poncho']) : 'none';
      o.gloves = r() < 0.5 ? 'riding_gloves' : 'none';
      o.belt = job === NPC_JOB.CARAVAN_GUARD ? pick(r, ['gunbelt_single', 'bandolier', 'gunbelt_dual']) : 'plain_belt';
      o.pants = fem ? 'riding_skirt' : pick(r, ['frontier_trousers', 'denim_work', 'leather_chaps']);
      o.boots = 'cowboy_boots';
      break;

    case NPC_JOB.MERCHANT:
      o.hat = fem ? pick(r, ['sun_bonnet', 'boater', 'none']) : pick(r, ['gambler', 'bowler', 'boater', 'none']);
      o.eyewear = r() < 0.3 ? 'round_specs' : 'none';
      o.neckwear = r() < 0.5 ? 'cravat' : 'bolo_tie';
      o.shirt = fem ? 'pioneer_blouse' : 'button_dress';
      o.vest = fem ? 'corset_bodice' : 'tailored_vest';
      o.coat = r() < 0.45 ? (fem ? 'shawl_wrap' : 'frock_coat') : 'none';
      o.pants = fem ? 'pioneer_skirt' : 'frontier_trousers';
      o.boots = 'lace_brogans';
      break;

    default: // HOMESTEADER / Town Resident
      if (fem) {
        o.hat = pick(r, ['sun_bonnet', 'boater', 'none', 'none']);
        o.shirt = pick(r, ['pioneer_blouse', 'eastern_henley', 'plaid_flannel']);
        o.vest = r() < 0.5 ? 'corset_bodice' : 'none';
        o.coat = r() < 0.42 ? 'shawl_wrap' : (r() < 0.25 ? 'ranch_jacket' : 'none');
        o.pants = r() < 0.62 ? 'pioneer_skirt' : 'riding_skirt';
        o.pantsColor = pick(r, CLOTH_PALETTE_MAIN).hex;
        o.boots = pick(r, ['lace_brogans', 'ankle_boots']);
      } else {
        o.hat = pick(r, ['flat_cap', 'bowler', 'cattleman', 'boater', 'none']);
        o.shirt = pick(r, ['eastern_henley', 'plaid_flannel', 'button_dress']);
        o.vest = r() < 0.45 ? 'tailored_vest' : 'none';
        o.coat = r() < 0.35 ? pick(r, ['ranch_jacket', 'duster_coat']) : 'none';
        o.belt = r() < 0.45 ? 'suspenders' : 'plain_belt';
        o.pants = pick(r, ['frontier_trousers', 'denim_work']);
        o.boots = pick(r, ['ankle_boots', 'cowboy_boots']);
      }
      break;
  }

  return sanitizeOutfit(o);
}

/**
 * Generates deterministic, full `CharacterRig` traits for any NPC ID + socialProfile!
 */
export function generateNpcCharacterTraits(profile) {
  const r = createSeededRng((profile.seed ^ 0x4f1bbcdc) >>> 0);
  const fem = profile.gender === 'feminine';
  const isNative = profile.isNative;

  // Pick role-plausible body build (e.g., blacksmiths/foundry workers skew broader & stockier)
  let buildPool = BUILD_PRESETS;
  if (profile.job === NPC_JOB.BLACKSMITH || profile.job === NPC_JOB.FOUNDRY_WORKER || profile.job === NPC_JOB.DOCKWORKER) {
    buildPool = BUILD_PRESETS.filter((b) => b.id === 'athletic' || b.id === 'stocky' || b.id === 'heavy' || b.id === 'hulking');
  } else if (profile.job === NPC_JOB.BANKER || profile.job === NPC_JOB.TAILOR) {
    buildPool = BUILD_PRESETS.filter((b) => b.id === 'slender' || b.id === 'lean' || b.id === 'average' || b.id === 'stocky');
  }
  const bp = pick(r, buildPool);

  const baseHeight = fem ? range(r, 1.57, 1.76) : range(r, 1.69, 1.94);
  const skinTone = isNative ? pick(r, SKIN_NATIVE) : pick(r, SKIN_TONES).hex;
  const hairColor = isNative ? pick(r, HAIR_NATIVE) : pick(r, HAIR_COLORS).hex;
  const hairGraying = profile.age > 45 ? range(r, 0.25, 0.78) : (profile.age > 36 ? range(r, 0.05, 0.22) : 0);

  let hairStyle;
  if (isNative) {
    hairStyle = fem ? pick(r, NATIVE_HAIR_FEM) : pick(r, NATIVE_HAIR_MASC);
  } else {
    hairStyle = fem ? pick(r, FEM_HAIR) : pick(r, MASC_HAIR);
  }

  let beardStyle = 'none';
  if (!fem && !isNative) {
    if (profile.job === NPC_JOB.MINER) {
      beardStyle = pick(r, ['full_beard', 'short_boxed', 'walrus', 'mutton_chops']);
    } else if (profile.job === NPC_JOB.BARTENDER || profile.job === NPC_JOB.BANKER) {
      beardStyle = pick(r, ['handlebar', 'walrus', 'van_dyke', 'mutton_chops', 'none']);
    } else if (r() < 0.64) {
      beardStyle = pick(r, BEARD_STYLES).id;
    }
  }

  const scar =
    profile.job === NPC_JOB.OUTLAW || profile.job === NPC_JOB.CARAVAN_GUARD
      ? (r() < 0.34 ? pick(r, ['cheek_slash', 'brow_cut', 'chin_scar', 'bridge_nose']) : 'none')
      : (r() < 0.08 ? 'brow_cut' : 'none');

  const faceMark =
    isNative && (profile.job === NPC_JOB.TRIBAL_SCOUT || profile.job === NPC_JOB.TRIBAL_HUNTER) && r() < 0.45
      ? pick(r, ['warpaint_cheeks', 'warpaint_band'])
      : (profile.job === NPC_JOB.MINER || profile.job === NPC_JOB.FOUNDRY_WORKER) && r() < 0.42
        ? 'soot_smudge'
        : 'none';

  const posture =
    profile.job === NPC_JOB.MARSHAL || profile.job === NPC_JOB.OUTLAW || profile.job === NPC_JOB.CARAVAN_GUARD
      ? 'gunslinger'
      : profile.job === NPC_JOB.BANKER || profile.job === NPC_JOB.TAILOR
        ? 'upright'
        : profile.age > 48
          ? 'stooped'
          : pick(r, POSTURE_OPTIONS).id;

  const outfit = generateOutfitForJob(r, profile);

  return sanitizeCharacterTraits({
    name: profile.fullName,
    gender: profile.gender,
    height: Math.round(baseHeight * 100) / 100,
    buildPreset: bp.id,
    shoulderWidth: bp.shoulderWidth + range(r, -0.05, 0.05),
    torsoMass: bp.torsoMass + range(r, -0.05, 0.05),
    hipWidth: bp.hipWidth + range(r, -0.04, 0.04),
    limbThickness: bp.limbThickness + range(r, -0.04, 0.04),
    headScale: range(r, 0.95, 1.05),
    posture,

    skinTone,
    freckles: !isNative && r() < 0.22 ? (r() < 0.7 ? 'light' : 'heavy') : 'none',
    weathered: Math.min(0.95, (profile.age - 18) * 0.015 + range(r, 0.08, 0.32)),
    scar,
    faceMark,

    faceShape: pick(r, FACE_SHAPES).id,
    jawWidth: range(r, 0.90, 1.12),
    chinLength: range(r, 0.90, 1.12),
    cheekbones: range(r, 0.90, 1.14),
    browRidge: range(r, 0.90, 1.14),
    noseStyle: pick(r, NOSE_STYLES).id,
    noseSize: range(r, 0.90, 1.12),
    earSize: range(r, 0.92, 1.08),
    lipFullness: range(r, 0.88, 1.12),
    mouthWidth: range(r, 0.92, 1.08),
    expression: pick(r, EXPRESSION_OPTIONS).id,

    eyeColor: isNative ? '#3b2416' : pick(r, EYE_COLORS).hex,
    heterochromia: false,
    rightEyeColor: '#3b2416',
    eyeShape: pick(r, EYE_SHAPES).id,
    eyeSize: range(r, 0.92, 1.08),
    eyeSpacing: range(r, 0.94, 1.06),
    eyebrowStyle: pick(r, EYEBROW_STYLES).id,
    eyebrowThickness: range(r, 0.88, 1.16),
    eyelashes: fem ? 'defined' : 'subtle',

    hairStyle,
    hairColor,
    hairGraying,
    beardStyle,
    beardColorMatch: true,
    beardColor: hairColor,

    outfit
  });
}

/**
 * Generates deterministic `HorseRig` traits for mounted NPCs (Patrols, Cowboys, Outlaws, Marshals, Escorts).
 */
export function generateNpcHorseTraits(seed, isNative = false) {
  const r = createSeededRng((seed ^ 0x7a39b21d) >>> 0);
  const bp = isNative
    ? HORSE_BUILD_PRESETS.find((b) => b.id === 'mustang') || HORSE_BUILD_PRESETS[0]
    : pick(r, HORSE_BUILD_PRESETS);

  const bStats = getBreedStats(bp.id, { randomize: true, seed });
  return sanitizeHorseTraits({
    name: 'Trail Mount',
    buildPreset: bp.id,
    height: Math.round((bp.height + range(r, -0.05, 0.05)) * 100) / 100,
    musculature: bp.musculature + range(r, -0.06, 0.06),
    neckArch: bp.neckArch + range(r, -0.06, 0.06),
    headProfile: pick(r, HORSE_HEAD_PROFILES).id,
    legFeathering: bp.id === 'draft' ? 'heavy' : (r() < 0.2 ? 'light' : 'none'),
    coatColor: pick(r, HORSE_COAT_COLORS).hex,
    pattern: isNative && r() < 0.65 ? pick(r, ['pinto_tobiano', 'pinto_overo', 'appaloosa_blanket', 'appaloosa_leopard']) : pick(r, HORSE_PATTERNS).id,
    patternColor: pick(r, HORSE_PATTERN_COLORS).hex,
    faceMarking: pick(r, HORSE_FACE_MARKINGS).id,
    legMarkings: pick(r, HORSE_LEG_MARKINGS).id,
    maneStyle: pick(r, HORSE_MANE_STYLES).id,
    tailStyle: pick(r, HORSE_TAIL_STYLES).id,
    maneColor: pick(r, HORSE_MANE_COLORS).hex,
    eyeColor: r() < 0.82 ? 'dark_brown' : pick(r, HORSE_EYE_COLORS).id,
    hoofColor: pick(r, HORSE_HOOF_COLORS).id,
    speedMult: bStats.speedMult,
    maxStamina: bStats.maxStamina,
    isOwned: true,
    ownerId: 'npc'
  });
}
