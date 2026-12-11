// Shared Modular Character Trait Schema, Options, Presets & Witness Descriptor
// Decoupled from rendering so Character Creator, 3rd-Person Avatar, NPCs,
// Witness Descriptions, Outfitting Shops, and Multiplayer share one clean data model.
import { STARTER_OUTFIT, computeOutfitConcealment, describeOutfitForWitness, sanitizeOutfit } from './clothingSchema.js';

export { STARTER_OUTFIT };

export const SKIN_TONES = [
  { id: 'porcelain', label: 'Porcelain', hex: '#f4d9c6' },
  { id: 'ivory', label: 'Fair Ivory', hex: '#ecc6aa' },
  { id: 'rosy', label: 'Rosy Fair', hex: '#e7b99b' },
  { id: 'peach', label: 'Warm Peach', hex: '#dfa986' },
  { id: 'sand', label: 'Sunlit Sand', hex: '#d39c73' },
  { id: 'olive', label: 'Golden Olive', hex: '#c79367' },
  { id: 'weathered', label: 'Weathered Tan', hex: '#bd855b' },
  { id: 'copper', label: 'Russet Copper', hex: '#ad6f4b' },
  { id: 'bronze', label: 'Warm Bronze', hex: '#9e6844' },
  { id: 'caramel', label: 'Rich Caramel', hex: '#8e5938' },
  { id: 'chestnut', label: 'Deep Chestnut', hex: '#77472c' },
  { id: 'umber', label: 'Dark Umber', hex: '#623923' },
  { id: 'espresso', label: 'Espresso', hex: '#4d2b1b' },
  { id: 'ebony', label: 'Deep Ebony', hex: '#392015' }
];

export const EYE_COLORS = [
  { id: 'dark_brown', label: 'Dark Brown', hex: '#3b2416' },
  { id: 'warm_amber', label: 'Warm Amber', hex: '#9c5d22' },
  { id: 'honey_gold', label: 'Honey Gold', hex: '#c48f32' },
  { id: 'hazel', label: 'Hazel', hex: '#766c36' },
  { id: 'forest_green', label: 'Forest Green', hex: '#396b45' },
  { id: 'emerald', label: 'Emerald', hex: '#2e825a' },
  { id: 'seafoam', label: 'Pale Seafoam', hex: '#6ea39a' },
  { id: 'steel_blue', label: 'Steel Blue', hex: '#486d8f' },
  { id: 'ice_blue', label: 'Ice Blue', hex: '#7eb2d6' },
  { id: 'slate_gray', label: 'Slate Gray', hex: '#6c7680' },
  { id: 'obsidian', label: 'Deep Obsidian', hex: '#1d1c22' },
  { id: 'violet_gray', label: 'Storm Violet', hex: '#6a5d82' }
];

export const HAIR_COLORS = [
  { id: 'jet_black', label: 'Jet Black', hex: '#191716' },
  { id: 'soft_charcoal', label: 'Charcoal', hex: '#2c2927' },
  { id: 'espresso', label: 'Dark Brown', hex: '#3d281c' },
  { id: 'chestnut', label: 'Chestnut', hex: '#5c3823' },
  { id: 'sun_brown', label: 'Light Brown', hex: '#7d5639' },
  { id: 'auburn', label: 'Warm Auburn', hex: '#7b331d' },
  { id: 'copper', label: 'Copper Red', hex: '#a64422' },
  { id: 'ginger', label: 'Ginger', hex: '#c76832' },
  { id: 'dirty_blonde', label: 'Dirty Blonde', hex: '#9c7e4e' },
  { id: 'golden_blonde', label: 'Golden Blonde', hex: '#cfa85c' },
  { id: 'wheat_blonde', label: 'Flaxen', hex: '#dfca92' },
  { id: 'salt_pepper', label: 'Salt & Pepper', hex: '#676460' },
  { id: 'silver_gray', label: 'Silver Gray', hex: '#9c9b99' },
  { id: 'snow_white', label: 'Snow White', hex: '#dcd9d2' }
];

export const GENDER_OPTIONS = [
  { id: 'masculine', label: 'Masculine', short: 'Masc' },
  { id: 'feminine', label: 'Feminine', short: 'Fem' },
  { id: 'androgynous', label: 'Androgynous', short: 'Neutral' }
];

export const BUILD_PRESETS = [
  { id: 'slender', label: 'Slender', shoulderWidth: 0.86, torsoMass: 0.80, hipWidth: 0.86, limbThickness: 0.83 },
  { id: 'lean', label: 'Lean', shoulderWidth: 0.96, torsoMass: 0.88, hipWidth: 0.92, limbThickness: 0.92 },
  { id: 'average', label: 'Average', shoulderWidth: 1.00, torsoMass: 1.00, hipWidth: 1.00, limbThickness: 1.00 },
  { id: 'athletic', label: 'Athletic', shoulderWidth: 1.13, torsoMass: 0.96, hipWidth: 0.96, limbThickness: 1.12 },
  { id: 'stocky', label: 'Stocky', shoulderWidth: 1.14, torsoMass: 1.16, hipWidth: 1.12, limbThickness: 1.16 },
  { id: 'heavy', label: 'Heavy', shoulderWidth: 1.12, torsoMass: 1.32, hipWidth: 1.24, limbThickness: 1.22 },
  { id: 'hulking', label: 'Hulking', shoulderWidth: 1.26, torsoMass: 1.22, hipWidth: 1.14, limbThickness: 1.28 }
];

export const POSTURE_OPTIONS = [
  { id: 'upright', label: 'Upright' },
  { id: 'relaxed', label: 'Relaxed' },
  { id: 'gunslinger', label: 'Gunslinger' },
  { id: 'stooped', label: 'Weathered' }
];

export const FACE_SHAPES = [
  { id: 'oval', label: 'Oval', jaw: 0.96, chin: 1.00, cheek: 1.00, width: 1.00 },
  { id: 'square', label: 'Square', jaw: 1.16, chin: 0.96, cheek: 1.05, width: 1.04 },
  { id: 'angular', label: 'Angular', jaw: 0.90, chin: 1.14, cheek: 1.15, width: 0.96 },
  { id: 'round', label: 'Round', jaw: 1.06, chin: 0.86, cheek: 1.12, width: 1.08 },
  { id: 'heart', label: 'Heart', jaw: 0.82, chin: 1.04, cheek: 1.14, width: 1.01 },
  { id: 'long', label: 'Long', jaw: 0.92, chin: 1.18, cheek: 0.92, width: 0.92 }
];

export const NOSE_STYLES = [
  { id: 'straight', label: 'Straight' },
  { id: 'aquiline', label: 'Aquiline' },
  { id: 'button', label: 'Button' },
  { id: 'broad', label: 'Broad' },
  { id: 'hooked', label: 'Hooked' },
  { id: 'flat', label: 'Flat' },
  { id: 'long', label: 'Long' }
];

export const EXPRESSION_OPTIONS = [
  { id: 'neutral', label: 'Calm' },
  { id: 'stern', label: 'Stern' },
  { id: 'warm', label: 'Warm' },
  { id: 'grim', label: 'Grim' },
  { id: 'smirk', label: 'Smirk' }
];

export const EYE_SHAPES = [
  { id: 'almond', label: 'Almond' },
  { id: 'wide', label: 'Wide' },
  { id: 'narrow', label: 'Narrow' },
  { id: 'hooded', label: 'Hooded' },
  { id: 'deep_set', label: 'Deep-Set' },
  { id: 'upturned', label: 'Upturned' }
];

export const EYEBROW_STYLES = [
  { id: 'natural', label: 'Natural' },
  { id: 'thick', label: 'Thick' },
  { id: 'arched', label: 'Arched' },
  { id: 'bushy', label: 'Bushy' },
  { id: 'thin', label: 'Thin' },
  { id: 'scarred', label: 'Notched' },
  { id: 'flat', label: 'Flat' }
];

export const EYELASH_OPTIONS = [
  { id: 'subtle', label: 'Subtle' },
  { id: 'defined', label: 'Defined' },
  { id: 'long', label: 'Long' }
];

export const FRECKLE_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'light', label: 'Light' },
  { id: 'heavy', label: 'Heavy' }
];

export const SCAR_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'cheek_slash', label: 'Cheek Slash' },
  { id: 'brow_cut', label: 'Brow Cut' },
  { id: 'lip_notch', label: 'Lip Scar' },
  { id: 'bridge_nose', label: 'Nose Bridge' },
  { id: 'chin_scar', label: 'Chin Scar' },
  { id: 'double_claw', label: 'Claw Marks' }
];

export const FACE_MARK_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'beauty_mark', label: 'Beauty Mark' },
  { id: 'stubble_shadow', label: '5-O’Clock Shadow' },
  { id: 'warpaint_cheeks', label: 'Cheek Stripes' },
  { id: 'warpaint_band', label: 'Eye Band' },
  { id: 'soot_smudge', label: 'Trail Dust' }
];

export const HAIR_STYLES = [
  { id: 'bald', label: 'Bald' },
  { id: 'buzz', label: 'Close Buzz' },
  { id: 'short_part', label: 'Side Part' },
  { id: 'slicked_back', label: 'Slick Back' },
  { id: 'messy_shag', label: 'Frontier Shag' },
  { id: 'curly_crop', label: 'Curly Crop' },
  { id: 'afro_short', label: 'Short Afro' },
  { id: 'afro_full', label: 'Full Afro' },
  { id: 'shoulder_waves', label: 'Shoulder Waves' },
  { id: 'long_straight', label: 'Long Straight' },
  { id: 'ponytail_low', label: 'Low Ponytail' },
  { id: 'ponytail_high', label: 'High Ponytail' },
  { id: 'frontier_bun', label: 'Nape Bun' },
  { id: 'twin_braids', label: 'Twin Braids' },
  { id: 'single_braid', label: 'Back Braid' },
  { id: 'mohawk_crest', label: 'Frontier Crest' },
  { id: 'locs_shoulder', label: 'Shoulder Locs' },
  { id: 'receding_side', label: 'Receding Sides' }
];

export const BEARD_STYLES = [
  { id: 'none', label: 'Clean-Shaven' },
  { id: 'stubble', label: 'Heavy Stubble' },
  { id: 'handlebar', label: 'Handlebar' },
  { id: 'walrus', label: 'Walrus' },
  { id: 'horseshoe', label: 'Horseshoe' },
  { id: 'pencil', label: 'Pencil Stache' },
  { id: 'goatee', label: 'Goatee' },
  { id: 'van_dyke', label: 'Van Dyke' },
  { id: 'mutton_chops', label: 'Mutton Chops' },
  { id: 'friendly_chops', label: 'Burnside' },
  { id: 'short_boxed', label: 'Trail Beard' },
  { id: 'full_beard', label: 'Full Beard' },
  { id: 'long_prospector', label: 'Prospector' },
  { id: 'chin_curtain', label: 'Chin Curtain' }
];

// Starter Eastern Traveler outfit is defined & exported from ./clothingSchema.js
export const DEFAULT_CHARACTER_TRAITS = {
  name: 'Elias Vance',
  gender: 'masculine',
  height: 1.78, // meters (1.50 .. 2.05)
  buildPreset: 'average',
  shoulderWidth: 1.00,
  torsoMass: 1.00,
  hipWidth: 1.00,
  limbThickness: 1.00,
  headScale: 1.00,
  posture: 'relaxed',

  skinTone: '#d39c73',
  freckles: 'none',
  weathered: 0.22,
  scar: 'none',
  faceMark: 'none',

  faceShape: 'oval',
  jawWidth: 1.00,
  chinLength: 1.00,
  cheekbones: 1.00,
  browRidge: 1.00,
  noseStyle: 'straight',
  noseSize: 1.00,
  earSize: 1.00,
  lipFullness: 1.00,
  mouthWidth: 1.00,
  expression: 'neutral',

  eyeColor: '#486d8f',
  heterochromia: false,
  rightEyeColor: '#9c5d22',
  eyeShape: 'almond',
  eyeSize: 1.00,
  eyeSpacing: 1.00,
  eyebrowStyle: 'natural',
  eyebrowThickness: 1.00,
  eyelashes: 'subtle',

  hairStyle: 'messy_shag',
  hairColor: '#3d281c',
  hairGraying: 0.0,

  beardStyle: 'short_boxed',
  beardColorMatch: true,
  beardColor: '#3d281c',

  outfit: { ...STARTER_OUTFIT }
};

export const CHARACTER_PRESETS = [
  {
    id: 'drifter',
    label: 'Drifter',
    traits: {
      name: 'Elias Vance',
      gender: 'masculine',
      height: 1.81,
      buildPreset: 'lean',
      shoulderWidth: 1.02,
      torsoMass: 0.90,
      hipWidth: 0.92,
      limbThickness: 0.95,
      headScale: 1.00,
      posture: 'gunslinger',
      skinTone: '#c79367',
      freckles: 'none',
      weathered: 0.38,
      scar: 'brow_cut',
      faceMark: 'none',
      faceShape: 'angular',
      jawWidth: 1.04,
      chinLength: 1.06,
      cheekbones: 1.12,
      browRidge: 1.14,
      noseStyle: 'aquiline',
      noseSize: 1.02,
      earSize: 0.98,
      lipFullness: 0.90,
      mouthWidth: 1.02,
      expression: 'stern',
      eyeColor: '#486d8f',
      heterochromia: false,
      rightEyeColor: '#486d8f',
      eyeShape: 'hooded',
      eyeSize: 0.95,
      eyeSpacing: 1.00,
      eyebrowStyle: 'scarred',
      eyebrowThickness: 1.10,
      eyelashes: 'subtle',
      hairStyle: 'messy_shag',
      hairColor: '#3d281c',
      hairGraying: 0.08,
      beardStyle: 'stubble',
      beardColorMatch: true,
      beardColor: '#3d281c'
    }
  },
  {
    id: 'frontierswoman',
    label: 'Pioneer',
    traits: {
      name: 'Clara Boone',
      gender: 'feminine',
      height: 1.67,
      buildPreset: 'lean',
      shoulderWidth: 0.92,
      torsoMass: 0.88,
      hipWidth: 1.02,
      limbThickness: 0.90,
      headScale: 1.00,
      posture: 'upright',
      skinTone: '#e7b99b',
      freckles: 'light',
      weathered: 0.16,
      scar: 'none',
      faceMark: 'none',
      faceShape: 'heart',
      jawWidth: 0.88,
      chinLength: 0.98,
      cheekbones: 1.12,
      browRidge: 0.84,
      noseStyle: 'button',
      noseSize: 0.92,
      earSize: 0.92,
      lipFullness: 1.12,
      mouthWidth: 0.96,
      expression: 'warm',
      eyeColor: '#396b45',
      heterochromia: false,
      rightEyeColor: '#396b45',
      eyeShape: 'almond',
      eyeSize: 1.08,
      eyeSpacing: 1.02,
      eyebrowStyle: 'arched',
      eyebrowThickness: 0.86,
      eyelashes: 'long',
      hairStyle: 'twin_braids',
      hairColor: '#a64422',
      hairGraying: 0.0,
      beardStyle: 'none',
      beardColorMatch: true,
      beardColor: '#a64422'
    }
  },
  {
    id: 'scout',
    label: 'Trail Scout',
    traits: {
      name: 'Tala Redhawk',
      gender: 'androgynous',
      height: 1.74,
      buildPreset: 'athletic',
      shoulderWidth: 1.05,
      torsoMass: 0.92,
      hipWidth: 0.95,
      limbThickness: 1.04,
      headScale: 0.99,
      posture: 'upright',
      skinTone: '#ad6f4b',
      freckles: 'none',
      weathered: 0.28,
      scar: 'bridge_nose',
      faceMark: 'warpaint_cheeks',
      faceShape: 'angular',
      jawWidth: 0.98,
      chinLength: 1.02,
      cheekbones: 1.22,
      browRidge: 1.02,
      noseStyle: 'aquiline',
      noseSize: 1.05,
      earSize: 0.96,
      lipFullness: 1.04,
      mouthWidth: 1.00,
      expression: 'neutral',
      eyeColor: '#1d1c22',
      heterochromia: false,
      rightEyeColor: '#1d1c22',
      eyeShape: 'narrow',
      eyeSize: 0.98,
      eyeSpacing: 1.03,
      eyebrowStyle: 'flat',
      eyebrowThickness: 1.02,
      eyelashes: 'defined',
      hairStyle: 'single_braid',
      hairColor: '#191716',
      hairGraying: 0.0,
      beardStyle: 'none',
      beardColorMatch: true,
      beardColor: '#191716'
    }
  },
  {
    id: 'prospector',
    label: 'Prospector',
    traits: {
      name: 'Gideon Pike',
      gender: 'masculine',
      height: 1.71,
      buildPreset: 'stocky',
      shoulderWidth: 1.12,
      torsoMass: 1.18,
      hipWidth: 1.10,
      limbThickness: 1.16,
      headScale: 1.04,
      posture: 'stooped',
      skinTone: '#bd855b',
      freckles: 'none',
      weathered: 0.85,
      scar: 'cheek_slash',
      faceMark: 'soot_smudge',
      faceShape: 'round',
      jawWidth: 1.14,
      chinLength: 0.94,
      cheekbones: 1.06,
      browRidge: 1.22,
      noseStyle: 'broad',
      noseSize: 1.18,
      earSize: 1.15,
      lipFullness: 0.88,
      mouthWidth: 1.06,
      expression: 'grim',
      eyeColor: '#6c7680',
      heterochromia: false,
      rightEyeColor: '#6c7680',
      eyeShape: 'deep_set',
      eyeSize: 0.88,
      eyeSpacing: 0.98,
      eyebrowStyle: 'bushy',
      eyebrowThickness: 1.38,
      eyelashes: 'subtle',
      hairStyle: 'receding_side',
      hairColor: '#9c9b99',
      hairGraying: 0.72,
      beardStyle: 'long_prospector',
      beardColorMatch: true,
      beardColor: '#9c9b99'
    }
  },
  {
    id: 'ironhand',
    label: 'Ironworker',
    traits: {
      name: 'Samuel Brooks',
      gender: 'masculine',
      height: 1.96,
      buildPreset: 'hulking',
      shoulderWidth: 1.25,
      torsoMass: 1.18,
      hipWidth: 1.10,
      limbThickness: 1.26,
      headScale: 0.98,
      posture: 'upright',
      skinTone: '#4d2b1b',
      freckles: 'none',
      weathered: 0.35,
      scar: 'chin_scar',
      faceMark: 'none',
      faceShape: 'square',
      jawWidth: 1.18,
      chinLength: 1.04,
      cheekbones: 1.12,
      browRidge: 1.15,
      noseStyle: 'broad',
      noseSize: 1.12,
      earSize: 1.00,
      lipFullness: 1.18,
      mouthWidth: 1.08,
      expression: 'neutral',
      eyeColor: '#3b2416',
      heterochromia: false,
      rightEyeColor: '#3b2416',
      eyeShape: 'almond',
      eyeSize: 1.00,
      eyeSpacing: 1.02,
      eyebrowStyle: 'thick',
      eyebrowThickness: 1.18,
      eyelashes: 'subtle',
      hairStyle: 'afro_short',
      hairColor: '#191716',
      hairGraying: 0.05,
      beardStyle: 'full_beard',
      beardColorMatch: true,
      beardColor: '#191716'
    }
  },
  {
    id: 'sharpshooter',
    label: 'Sharpshooter',
    traits: {
      name: 'Nadia Okafor',
      gender: 'feminine',
      height: 1.76,
      buildPreset: 'athletic',
      shoulderWidth: 1.04,
      torsoMass: 0.90,
      hipWidth: 1.04,
      limbThickness: 1.02,
      headScale: 0.99,
      posture: 'gunslinger',
      skinTone: '#623923',
      freckles: 'none',
      weathered: 0.14,
      scar: 'lip_notch',
      faceMark: 'none',
      faceShape: 'oval',
      jawWidth: 0.94,
      chinLength: 1.02,
      cheekbones: 1.18,
      browRidge: 0.92,
      noseStyle: 'flat',
      noseSize: 1.00,
      earSize: 0.94,
      lipFullness: 1.24,
      mouthWidth: 1.04,
      expression: 'smirk',
      eyeColor: '#9c5d22',
      heterochromia: false,
      rightEyeColor: '#9c5d22',
      eyeShape: 'upturned',
      eyeSize: 1.06,
      eyeSpacing: 1.04,
      eyebrowStyle: 'arched',
      eyebrowThickness: 0.95,
      eyelashes: 'long',
      hairStyle: 'locs_shoulder',
      hairColor: '#191716',
      hairGraying: 0.0,
      beardStyle: 'none',
      beardColorMatch: true,
      beardColor: '#191716'
    }
  },
  {
    id: 'gambler',
    label: 'Riverboat Gambler',
    traits: {
      name: 'Julian Mercer',
      gender: 'masculine',
      height: 1.84,
      buildPreset: 'slender',
      shoulderWidth: 0.94,
      torsoMass: 0.84,
      hipWidth: 0.90,
      limbThickness: 0.88,
      headScale: 1.00,
      posture: 'relaxed',
      skinTone: '#ecc6aa',
      freckles: 'none',
      weathered: 0.12,
      scar: 'none',
      faceMark: 'beauty_mark',
      faceShape: 'long',
      jawWidth: 0.92,
      chinLength: 1.12,
      cheekbones: 1.08,
      browRidge: 0.96,
      noseStyle: 'long',
      noseSize: 1.02,
      earSize: 0.96,
      lipFullness: 0.94,
      mouthWidth: 1.02,
      expression: 'smirk',
      eyeColor: '#7eb2d6',
      heterochromia: true,
      rightEyeColor: '#766c36',
      eyeShape: 'narrow',
      eyeSize: 0.98,
      eyeSpacing: 1.00,
      eyebrowStyle: 'thin',
      eyebrowThickness: 0.84,
      eyelashes: 'defined',
      hairStyle: 'slicked_back',
      hairColor: '#2c2927',
      hairGraying: 0.12,
      beardStyle: 'van_dyke',
      beardColorMatch: true,
      beardColor: '#2c2927'
    }
  },
  {
    id: 'homesteader',
    label: 'Homesteader',
    traits: {
      name: 'Maeve Lindqvist',
      gender: 'feminine',
      height: 1.60,
      buildPreset: 'stocky',
      shoulderWidth: 1.02,
      torsoMass: 1.12,
      hipWidth: 1.18,
      limbThickness: 1.06,
      headScale: 1.02,
      posture: 'upright',
      skinTone: '#f4d9c6',
      freckles: 'heavy',
      weathered: 0.25,
      scar: 'none',
      faceMark: 'none',
      faceShape: 'round',
      jawWidth: 0.98,
      chinLength: 0.92,
      cheekbones: 1.06,
      browRidge: 0.85,
      noseStyle: 'straight',
      noseSize: 0.94,
      earSize: 0.95,
      lipFullness: 1.06,
      mouthWidth: 0.98,
      expression: 'warm',
      eyeColor: '#7eb2d6',
      heterochromia: false,
      rightEyeColor: '#7eb2d6',
      eyeShape: 'wide',
      eyeSize: 1.10,
      eyeSpacing: 1.00,
      eyebrowStyle: 'natural',
      eyebrowThickness: 0.90,
      eyelashes: 'defined',
      hairStyle: 'frontier_bun',
      hairColor: '#cfa85c',
      hairGraying: 0.0,
      beardStyle: 'none',
      beardColorMatch: true,
      beardColor: '#cfa85c'
    }
  }
];

const FIRST_NAMES_MASC = [
  'Elias', 'Wyatt', 'Caleb', 'Silas', 'Gideon', 'Arthur', 'Nathaniel', 'Samuel',
  'Julian', 'Harlan', 'Jesse', 'Amos', 'Boone', 'Levi', 'Jasper', 'Cole', 'Mateo', 'Henry'
];
const FIRST_NAMES_FEM = [
  'Clara', 'Maeve', 'Abigail', 'Nadia', 'Sadie', 'Evelyn', 'Nora', 'Hannah',
  'Josephine', 'Miriam', 'Ruby', 'Willa', 'Lydia', 'Elena', 'Hattie', 'Cora', 'Ada', 'Iris'
];
const FIRST_NAMES_NEUTRAL = [
  'Rowan', 'Morgan', 'Tala', 'Quinn', 'Dakota', 'Sage', 'Ellis', 'Avery', 'Shiloh', 'Wren', 'River', 'Jordan'
];
const LAST_NAMES = [
  'Vance', 'Boone', 'Calloway', 'Mercer', 'Holloway', 'Pike', 'Brooks', 'Okafor',
  'Redhawk', 'Lindqvist', 'Alvarez', 'Thornton', 'Kestrel', 'Whitaker', 'Crowe',
  'Maddox', 'Sterling', 'Bramwell', 'Hargrove', 'Delaney', 'Sutton', 'McAllister'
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

export function generateFrontierName(gender = 'masculine') {
  const pool =
    gender === 'feminine'
      ? FIRST_NAMES_FEM
      : gender === 'androgynous'
        ? FIRST_NAMES_NEUTRAL
        : FIRST_NAMES_MASC;
  return `${pick(pool)} ${pick(LAST_NAMES)}`;
}

export function formatHeightImperial(meters) {
  const totalInches = Math.round(meters / 0.0254);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}'${inches}"`;
}

export function sanitizeCharacterTraits(raw = {}) {
  const d = DEFAULT_CHARACTER_TRAITS;
  const hasId = (list, val, fallback) => (list.some((item) => item.id === val) ? val : fallback);

  const hairColor = isValidHex(raw.hairColor) ? raw.hairColor : d.hairColor;
  const beardColorMatch = raw.beardColorMatch !== undefined ? Boolean(raw.beardColorMatch) : d.beardColorMatch;

  return {
    name: typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim().slice(0, 28) : d.name,
    gender: hasId(GENDER_OPTIONS, raw.gender, d.gender),
    height: Math.round(clamp(raw.height ?? d.height, 1.50, 2.05) * 100) / 100,
    buildPreset: hasId(BUILD_PRESETS, raw.buildPreset, d.buildPreset),
    shoulderWidth: clamp(raw.shoulderWidth ?? d.shoulderWidth, 0.78, 1.28),
    torsoMass: clamp(raw.torsoMass ?? d.torsoMass, 0.75, 1.35),
    hipWidth: clamp(raw.hipWidth ?? d.hipWidth, 0.80, 1.28),
    limbThickness: clamp(raw.limbThickness ?? d.limbThickness, 0.78, 1.30),
    headScale: clamp(raw.headScale ?? d.headScale, 0.88, 1.14),
    posture: hasId(POSTURE_OPTIONS, raw.posture, d.posture),

    skinTone: isValidHex(raw.skinTone) ? raw.skinTone : d.skinTone,
    freckles: hasId(FRECKLE_OPTIONS, raw.freckles, d.freckles),
    weathered: clamp(raw.weathered ?? d.weathered, 0, 1),
    scar: hasId(SCAR_OPTIONS, raw.scar, d.scar),
    faceMark: hasId(FACE_MARK_OPTIONS, raw.faceMark, d.faceMark),

    faceShape: hasId(FACE_SHAPES, raw.faceShape, d.faceShape),
    jawWidth: clamp(raw.jawWidth ?? d.jawWidth, 0.78, 1.24),
    chinLength: clamp(raw.chinLength ?? d.chinLength, 0.75, 1.28),
    cheekbones: clamp(raw.cheekbones ?? d.cheekbones, 0.75, 1.30),
    browRidge: clamp(raw.browRidge ?? d.browRidge, 0.70, 1.35),
    noseStyle: hasId(NOSE_STYLES, raw.noseStyle, d.noseStyle),
    noseSize: clamp(raw.noseSize ?? d.noseSize, 0.75, 1.30),
    earSize: clamp(raw.earSize ?? d.earSize, 0.75, 1.35),
    lipFullness: clamp(raw.lipFullness ?? d.lipFullness, 0.70, 1.35),
    mouthWidth: clamp(raw.mouthWidth ?? d.mouthWidth, 0.80, 1.25),
    expression: hasId(EXPRESSION_OPTIONS, raw.expression, d.expression),

    eyeColor: isValidHex(raw.eyeColor) ? raw.eyeColor : d.eyeColor,
    heterochromia: Boolean(raw.heterochromia ?? d.heterochromia),
    rightEyeColor: isValidHex(raw.rightEyeColor) ? raw.rightEyeColor : d.rightEyeColor,
    eyeShape: hasId(EYE_SHAPES, raw.eyeShape, d.eyeShape),
    eyeSize: clamp(raw.eyeSize ?? d.eyeSize, 0.80, 1.25),
    eyeSpacing: clamp(raw.eyeSpacing ?? d.eyeSpacing, 0.85, 1.18),
    eyebrowStyle: hasId(EYEBROW_STYLES, raw.eyebrowStyle, d.eyebrowStyle),
    eyebrowThickness: clamp(raw.eyebrowThickness ?? d.eyebrowThickness, 0.65, 1.45),
    eyelashes: hasId(EYELASH_OPTIONS, raw.eyelashes, d.eyelashes),

    hairStyle: hasId(HAIR_STYLES, raw.hairStyle, d.hairStyle),
    hairColor,
    hairGraying: clamp(raw.hairGraying ?? d.hairGraying, 0, 1),

    beardStyle: hasId(BEARD_STYLES, raw.beardStyle, d.beardStyle),
    beardColorMatch,
    beardColor: beardColorMatch ? hairColor : (isValidHex(raw.beardColor) ? raw.beardColor : hairColor),

    // Full modular 1865 Frontier outfit (starter linen by default; customizable at Outfitters!)
    outfit: sanitizeOutfit(raw.outfit)
  };
}

export function randomizeCharacterTraits(scope = 'all', baseTraits = DEFAULT_CHARACTER_TRAITS) {
  const next = sanitizeCharacterTraits(baseTraits);
  const randRange = (min, max) => min + Math.random() * (max - min);

  if (scope === 'all' || scope === 'body') {
    next.gender = pick(GENDER_OPTIONS).id;
    next.name = generateFrontierName(next.gender);
    const build = pick(BUILD_PRESETS);
    next.buildPreset = build.id;
    const baseHeight = next.gender === 'feminine' ? randRange(1.53, 1.84) : randRange(1.62, 2.02);
    next.height = Math.round(baseHeight * 100) / 100;
    next.shoulderWidth = clamp(build.shoulderWidth + randRange(-0.08, 0.08), 0.78, 1.28);
    next.torsoMass = clamp(build.torsoMass + randRange(-0.08, 0.08), 0.75, 1.35);
    next.hipWidth = clamp(build.hipWidth + randRange(-0.08, 0.08), 0.80, 1.28);
    next.limbThickness = clamp(build.limbThickness + randRange(-0.07, 0.07), 0.78, 1.30);
    next.headScale = randRange(0.94, 1.07);
    next.posture = pick(POSTURE_OPTIONS).id;
  }

  if (scope === 'all' || scope === 'skin') {
    next.skinTone = pick(SKIN_TONES).hex;
    next.freckles = Math.random() < 0.34 ? pick(FRECKLE_OPTIONS.slice(1)).id : 'none';
    next.weathered = Math.random() < 0.65 ? randRange(0.05, 0.42) : randRange(0.45, 0.92);
    next.scar = Math.random() < 0.35 ? pick(SCAR_OPTIONS.slice(1)).id : 'none';
    next.faceMark = Math.random() < 0.25 ? pick(FACE_MARK_OPTIONS.slice(1)).id : 'none';
  }

  if (scope === 'all' || scope === 'face') {
    const shape = pick(FACE_SHAPES);
    next.faceShape = shape.id;
    next.jawWidth = clamp(shape.jaw + randRange(-0.10, 0.10), 0.78, 1.24);
    next.chinLength = clamp(shape.chin + randRange(-0.10, 0.10), 0.75, 1.28);
    next.cheekbones = clamp(shape.cheek + randRange(-0.10, 0.10), 0.75, 1.30);
    next.browRidge = next.gender === 'feminine' ? randRange(0.75, 1.05) : randRange(0.90, 1.28);
    next.noseStyle = pick(NOSE_STYLES).id;
    next.noseSize = randRange(0.84, 1.18);
    next.earSize = randRange(0.86, 1.16);
    next.lipFullness = randRange(0.82, 1.24);
    next.mouthWidth = randRange(0.88, 1.14);
    next.expression = pick(EXPRESSION_OPTIONS).id;
  }

  if (scope === 'all' || scope === 'eyes') {
    next.eyeColor = pick(EYE_COLORS).hex;
    next.heterochromia = Math.random() < 0.12;
    next.rightEyeColor = next.heterochromia ? pick(EYE_COLORS).hex : next.eyeColor;
    next.eyeShape = pick(EYE_SHAPES).id;
    next.eyeSize = randRange(0.88, 1.16);
    next.eyeSpacing = randRange(0.92, 1.10);
    next.eyebrowStyle = pick(EYEBROW_STYLES).id;
    next.eyebrowThickness = next.gender === 'feminine' ? randRange(0.74, 1.06) : randRange(0.88, 1.32);
    next.eyelashes = next.gender === 'feminine' ? pick(['defined', 'long']) : pick(['subtle', 'defined']);
  }

  if (scope === 'all' || scope === 'hair') {
    next.hairStyle = pick(HAIR_STYLES).id;
    next.hairColor = pick(HAIR_COLORS).hex;
    next.hairGraying = Math.random() < 0.24 ? randRange(0.15, 0.85) : 0.0;
    if (next.beardColorMatch) next.beardColor = next.hairColor;
  }

  if (scope === 'all' || scope === 'beard') {
    const beardChance = next.gender === 'masculine' ? 0.72 : next.gender === 'androgynous' ? 0.22 : 0.0;
    next.beardStyle = Math.random() < beardChance ? pick(BEARD_STYLES.slice(1)).id : 'none';
    next.beardColorMatch = true;
    next.beardColor = next.hairColor;
  }

  return sanitizeCharacterTraits(next);
}

/**
 * Generates a natural-language physical witness description from trait data.
 * Directly powers the Signature Witness & Description System (AGENTS.md §2).
 */
export function describeCharacterAppearance(traits) {
  const t = sanitizeCharacterTraits(traits);

  const heightWord =
    t.height >= 1.92 ? 'towering' :
    t.height >= 1.83 ? 'tall' :
    t.height <= 1.60 ? 'short' :
    t.height <= 1.68 ? 'slight' : 'medium-height';

  const buildWord =
    t.buildPreset === 'hulking' ? 'broad-shouldered' :
    t.buildPreset === 'heavy' ? 'heavy-set' :
    t.buildPreset === 'stocky' ? 'stocky' :
    t.buildPreset === 'athletic' ? 'athletic' :
    t.buildPreset === 'slender' ? 'slender' :
    t.buildPreset === 'lean' ? 'lean' : '';

  const personWord =
    t.gender === 'masculine' ? 'man' :
    t.gender === 'feminine' ? 'woman' : 'traveler';

  const hairStyleObj = HAIR_STYLES.find((h) => h.id === t.hairStyle);
  const hairColorObj = HAIR_COLORS.find((c) => c.hex.toLowerCase() === t.hairColor.toLowerCase());
  const hairColorLabel = t.hairGraying > 0.55
    ? 'graying'
    : (hairColorObj ? hairColorObj.label.toLowerCase() : 'colored');

  const hairPhrase =
    t.hairStyle === 'bald'
      ? 'shaved head'
      : `${hairColorLabel} ${hairStyleObj ? hairStyleObj.label.toLowerCase() : 'hair'}`;

  const beardObj = BEARD_STYLES.find((b) => b.id === t.beardStyle);
  const beardPhrase = t.beardStyle !== 'none' && beardObj ? beardObj.label.toLowerCase() : null;

  const scarObj = SCAR_OPTIONS.find((s) => s.id === t.scar);
  const scarPhrase = t.scar !== 'none' && scarObj ? scarObj.label.toLowerCase() : null;

  const eyeObj = EYE_COLORS.find((e) => e.hex.toLowerCase() === t.eyeColor.toLowerCase());
  const eyePhrase = t.heterochromia
    ? 'mismatched eyes'
    : (eyeObj ? `${eyeObj.label.toLowerCase()} eyes` : 'distinct eyes');

  const outfitNotes = describeOutfitForWitness(t.outfit);
  const hidden = computeOutfitConcealment(t.outfit);
  const effectiveBuild = hidden.has('build') ? '' : buildWord;
  const descriptorParts = [heightWord, effectiveBuild, personWord].filter(Boolean).join(' ');

  const isLongHair =
    t.hairStyle === 'shoulder_waves' ||
    t.hairStyle === 'long_straight' ||
    t.hairStyle === 'ponytail_low' ||
    t.hairStyle === 'ponytail_high' ||
    t.hairStyle === 'twin_braids' ||
    t.hairStyle === 'single_braid' ||
    t.hairStyle === 'locs_shoulder';
  const visibleHair = hidden.has('hair')
    ? null
    : (hidden.has('hair_crown') ? (isLongHair ? `${hairColorLabel} long hair` : null) : hairPhrase);

  const visibleBeard = (hidden.has('beard') || hidden.has('lower_face')) ? null : beardPhrase;

  const isLowerScar = t.scar === 'cheek_slash' || t.scar === 'lip_notch' || t.scar === 'chin_scar' || t.scar === 'double_claw';
  const isBrowScar = t.scar === 'brow_cut';
  const scarHidden =
    (isLowerScar && (hidden.has('scar_lower') || hidden.has('lower_face'))) ||
    (isBrowScar && hidden.has('brow'));
  const visibleScar = scarHidden ? null : scarPhrase;

  const visibleEye = hidden.has('eyes')
    ? null
    : (hidden.has('eye_one') && t.heterochromia ? (eyeObj ? `${eyeObj.label.toLowerCase()} eye` : null) : eyePhrase);

  const details = [
    ...outfitNotes,
    visibleHair,
    visibleBeard,
    visibleScar || visibleEye
  ].filter(Boolean);

  return `${descriptorParts.charAt(0).toUpperCase() + descriptorParts.slice(1)} · ${details.join(' · ')}`;
}
