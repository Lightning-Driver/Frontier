// Modular 1865 Frontier Clothing Catalog, Color Palettes, Presets & Witness Helpers
// Uses authentic historical `retailPrice` metadata integrated with the Milestone 3 economy.

export const CLOTHING_TEST_MODE_FREE = false;

// ============================================================================
// 10 Independent Modular Clothing Slots (85+ Distinct 3D Wearable Pieces)
// ============================================================================

export const HAT_STYLES = [
  { id: 'none',            label: 'Bareheaded',        retailPrice: 0,  tucksHair: false, hides: [] },
  { id: 'cattleman',       label: 'Cattleman Stetson', retailPrice: 12, tucksHair: true,  hides: ['hair_crown'] },
  { id: 'gambler',         label: 'Riverboat Gambler', retailPrice: 16, tucksHair: true,  hides: ['hair_crown'] },
  { id: 'pinch_front',     label: 'Frontier Ranger',   retailPrice: 14, tucksHair: true,  hides: ['hair_crown'] },
  { id: 'sombrero',        label: 'Vaquero Sombrero',  retailPrice: 18, tucksHair: true,  hides: ['hair_crown', 'brow'] },
  { id: 'bowler',          label: 'Eastern Bowler',    retailPrice: 15, tucksHair: true,  hides: ['hair_crown'] },
  { id: 'top_hat',         label: 'Stovepipe Top Hat', retailPrice: 24, tucksHair: true,  hides: ['hair_crown'] },
  { id: 'flat_cap',        label: 'Dockworker Cap',    retailPrice: 7,  tucksHair: true,  hides: ['hair_crown'] },
  { id: 'cavalry_slouch',  label: 'Cavalry Slouch',    retailPrice: 15, tucksHair: true,  hides: ['hair_crown', 'brow'] },
  { id: 'kepi',            label: 'Frontier Kepi',     retailPrice: 10, tucksHair: true,  hides: ['hair_crown'] },
  { id: 'boater',          label: 'Straw Boater',      retailPrice: 9,  tucksHair: true,  hides: ['hair_crown'] },
  { id: 'sun_bonnet',      label: 'Pioneer Bonnet',    retailPrice: 8,  tucksHair: true,  hides: ['hair', 'hair_crown'] },
  { id: 'coonskin',        label: 'Coonskin Cap',      retailPrice: 14, tucksHair: true,  hides: ['hair', 'hair_crown'] },
  { id: 'tricorn_trapper', label: 'Wide Trapper Hat',  retailPrice: 13, tucksHair: true,  hides: ['hair_crown', 'brow'] },
  { id: 'headband',        label: 'Trail Headband',    retailPrice: 4,  tucksHair: false, hides: ['brow'] }
];

export const EYEWEAR_STYLES = [
  { id: 'none',           label: 'None',               retailPrice: 0,  hides: [] },
  { id: 'round_specs',    label: 'Wire Spectacles',    retailPrice: 11, hides: [] },
  { id: 'tinted_specs',   label: 'Amber Sun Specs',    retailPrice: 14, hides: ['eyes'] },
  { id: 'monocle',        label: 'Brass Monocle',      retailPrice: 18, hides: [] },
  { id: 'eyepatch_left',  label: 'Eyepatch (Left)',    retailPrice: 6,  hides: ['eye_one'] },
  { id: 'eyepatch_right', label: 'Eyepatch (Right)',   retailPrice: 6,  hides: ['eye_one'] },
  { id: 'bandana_mask',   label: 'Outlaw Face Mask',   retailPrice: 5,  hides: ['beard', 'lower_face', 'scar_lower'] }
];

export const NECKWEAR_STYLES = [
  { id: 'none',              label: 'None',               retailPrice: 0,  hides: [] },
  { id: 'bandana_neck',      label: 'Trail Neckerchief',  retailPrice: 4,  hides: ['neck'] },
  { id: 'bolo_tie',          label: 'Turquoise Bolo Tie', retailPrice: 12, hides: [] },
  { id: 'bow_tie',           label: 'Saloon Bow Tie',     retailPrice: 8,  hides: [] },
  { id: 'cravat',            label: 'Victorian Cravat',   retailPrice: 14, hides: ['neck'] },
  { id: 'scarf_trail',       label: 'Knitted Trail Scarf',retailPrice: 9,  hides: ['neck', 'chin'] },
  { id: 'sheriff_medallion', label: 'Frontier Medallion', retailPrice: 15, hides: [] }
];

export const SHIRT_STYLES = [
  { id: 'eastern_henley',   label: 'Eastern Henley',      retailPrice: 5,  hides: [] },
  { id: 'button_dress',     label: 'Dress Shirt',         retailPrice: 11, hides: [] },
  { id: 'plaid_flannel',    label: 'Plaid Flannel',       retailPrice: 9,  hides: [] },
  { id: 'striped_saloon',   label: 'Striped Saloon',      retailPrice: 12, hides: [] },
  { id: 'bib_front',        label: 'Cavalry Bib Shirt',   retailPrice: 14, hides: [] },
  { id: 'pioneer_blouse',   label: 'Pioneer Blouse',      retailPrice: 12, hides: [] },
  { id: 'fringe_buckskin',  label: 'Buckskin Fringed',    retailPrice: 16, hides: [] },
  { id: 'union_suit',       label: 'Thermal Union',       retailPrice: 7,  hides: [] },
  { id: 'sleeveless_trail', label: 'Sleeveless Ranch',    retailPrice: 6,  hides: [] },
  { id: 'tunic_frontier',   label: 'Frontier Tunic',      retailPrice: 10, hides: [] }
];

export const VEST_STYLES = [
  { id: 'none',            label: 'None',               retailPrice: 0,  hides: [] },
  { id: 'tailored_vest',   label: 'Tailored Waistcoat', retailPrice: 16, hides: ['shirt'] },
  { id: 'leather_vest',    label: 'Laced Leather Vest', retailPrice: 15, hides: ['shirt'] },
  { id: 'sheepskin_vest',  label: 'Shearling Vest',     retailPrice: 19, hides: ['shirt'] },
  { id: 'double_breasted', label: 'Riverboat Brocade',  retailPrice: 22, hides: ['shirt'] },
  { id: 'quilted_vest',    label: 'Quilted Trail Vest', retailPrice: 14, hides: ['shirt'] },
  { id: 'corset_bodice',   label: 'Pioneer Bodice',     retailPrice: 16, hides: ['shirt'] }
];

export const COAT_STYLES = [
  { id: 'none',            label: 'None',               retailPrice: 0,  hides: [] },
  { id: 'duster_coat',     label: 'Riding Duster',      retailPrice: 28, hides: ['shirt', 'vest', 'build'] },
  { id: 'frontier_poncho', label: 'Serape Poncho',      retailPrice: 22, hides: ['shirt', 'vest', 'build'] },
  { id: 'frock_coat',      label: 'Victorian Frock',    retailPrice: 32, hides: ['shirt'] },
  { id: 'tailcoat',        label: 'Swallowtail Coat',   retailPrice: 36, hides: ['shirt'] },
  { id: 'ranch_jacket',    label: 'Ranch Jacket',       retailPrice: 20, hides: ['shirt'] },
  { id: 'shearling_coat',  label: 'Mountain Shearling', retailPrice: 34, hides: ['shirt', 'vest', 'build'] },
  { id: 'buckskin_coat',   label: 'Fringed Scout Coat', retailPrice: 26, hides: ['shirt', 'vest'] },
  { id: 'cavalry_coat',    label: 'Cavalry Tunic Coat', retailPrice: 30, hides: ['shirt', 'vest'] },
  { id: 'shawl_wrap',      label: 'Woven Frontier Shawl', retailPrice: 14, hides: ['shirt', 'build'] },
  { id: 'cape_drifter',    label: 'Drifter Mantle',     retailPrice: 24, hides: ['shirt', 'vest', 'build'] }
];

export const GLOVE_STYLES = [
  { id: 'none',              label: 'Bare Hands',         retailPrice: 0,  hides: [] },
  { id: 'riding_gloves',     label: 'Riding Gloves',      retailPrice: 8,  hides: ['hands'] },
  { id: 'gauntlet_gloves',   label: 'Cowboy Gauntlets',   retailPrice: 13, hides: ['hands'] },
  { id: 'fingerless_gloves', label: 'Outlaw Fingerless',  retailPrice: 7,  hides: [] },
  { id: 'leather_bracers',   label: 'Laced Bracers',      retailPrice: 9,  hides: [] }
];

export const BELT_STYLES = [
  { id: 'plain_belt',        label: 'Plain Leather Belt', retailPrice: 4,  hides: [] },
  { id: 'gunbelt_single',    label: 'Single Gunbelt',     retailPrice: 16, hides: [] },
  { id: 'gunbelt_dual',      label: 'Twin Gunslinger',    retailPrice: 24, hides: [] },
  { id: 'bandolier',         label: 'Chest Bandolier',    retailPrice: 18, hides: [] },
  { id: 'gunbelt_bandolier', label: 'Outlaw Full Rig',    retailPrice: 30, hides: [] },
  { id: 'sash_vaquero',      label: 'Vaquero Waist Sash', retailPrice: 10, hides: [] },
  { id: 'suspenders',        label: 'Trail Suspenders',   retailPrice: 8,  hides: [] }
];

export const PANTS_STYLES = [
  { id: 'frontier_trousers', label: 'Canvas Trousers',    retailPrice: 6,  hides: [] },
  { id: 'denim_work',        label: 'Indigo Work Denim',  retailPrice: 10, hides: [] },
  { id: 'striped_trousers',  label: 'Pinstripe Slacks',   retailPrice: 14, hides: [] },
  { id: 'leather_chaps',     label: 'Batwing Chaps',      retailPrice: 20, hides: ['pants'] },
  { id: 'woolly_chaps',      label: 'Angora Woolly Chaps',retailPrice: 24, hides: ['pants'] },
  { id: 'buckskin_leggings', label: 'Fringed Buckskin',   retailPrice: 16, hides: [] },
  { id: 'cavalry_breeches',  label: 'Cavalry Breeches',   retailPrice: 15, hides: [] },
  { id: 'riding_skirt',      label: 'Divided Riding Skirt', retailPrice: 16, hides: ['legs'] },
  { id: 'pioneer_skirt',     label: 'Prairie Trail Skirt',  retailPrice: 14, hides: ['legs'] }
];

export const BOOT_STYLES = [
  { id: 'ankle_boots',   label: 'Work Boots',        retailPrice: 8,  hides: [] },
  { id: 'cowboy_boots',  label: 'Western Boots',     retailPrice: 16, hides: [] },
  { id: 'cowboy_spurs',  label: 'Boots & Spurs',     retailPrice: 22, hides: [] },
  { id: 'cavalry_boots', label: 'Tall Cavalry',      retailPrice: 20, hides: [] },
  { id: 'moccasins',     label: 'Buckskin Moccasins',retailPrice: 11, hides: [] },
  { id: 'lace_brogans',  label: 'Victorian Lace-Up', retailPrice: 15, hides: [] },
  { id: 'miner_boots',   label: 'Heavy Miner Boots', retailPrice: 14, hides: [] }
];

// ============================================================================
// Rich 1865 Frontier Dye & Leather Color Palettes
// ============================================================================

export const CLOTH_PALETTE_MAIN = [
  { id: 'ivory_linen',   label: 'Ivory Linen',    hex: '#dfd3bc' },
  { id: 'cream_wool',    label: 'Warm Cream',     hex: '#e8dfcd' },
  { id: 'trail_sand',    label: 'Trail Sand',     hex: '#c9ab80' },
  { id: 'buckskin_tan',  label: 'Buckskin Tan',   hex: '#b8854e' },
  { id: 'ochre_gold',    label: 'Ochre Gold',     hex: '#c38b3c' },
  { id: 'rust_red',      label: 'Canyon Rust',    hex: '#943c2c' },
  { id: 'crimson_velvet',label: 'Saloon Crimson', hex: '#782226' },
  { id: 'burgundy',      label: 'Deep Burgundy',  hex: '#541e27' },
  { id: 'prairie_sage',  label: 'Prairie Sage',   hex: '#6d7c5f' },
  { id: 'pine_green',    label: 'Pine Forest',    hex: '#2e4c3b' },
  { id: 'slate_blue',    label: 'Frontier Slate', hex: '#486075' },
  { id: 'cavalry_navy',  label: 'Cavalry Navy',   hex: '#23324a' },
  { id: 'indigo_denim',  label: 'Work Indigo',    hex: '#344760' },
  { id: 'saddle_brown',  label: 'Saddle Brown',   hex: '#5e3b24' },
  { id: 'espresso_hide', label: 'Dark Espresso',  hex: '#362319' },
  { id: 'charcoal_wool', label: 'Charcoal Wool',  hex: '#333336' },
  { id: 'obsidian_black',label: 'Outlaw Black',   hex: '#1c1b1d' },
  { id: 'dust_gray',     label: 'Trail Dust',     hex: '#847b70' }
];

export const LEATHER_PALETTE = [
  { id: 'raw_tan',      label: 'Rawhide Tan',   hex: '#b37a46' },
  { id: 'russet',       label: 'Russet Saddle', hex: '#854626' },
  { id: 'chestnut',     label: 'Chestnut',      hex: '#5c331c' },
  { id: 'walnut',       label: 'Dark Walnut',   hex: '#472f1e' },
  { id: 'espresso',     label: 'Espresso Boot', hex: '#2f2118' },
  { id: 'ebony_hide',   label: 'Black Leather', hex: '#1b1817' },
  { id: 'oxblood',      label: 'Oxblood',       hex: '#562121' },
  { id: 'ivory_fleece', label: 'Cream Wool',    hex: '#d9cdb4' },
  { id: 'charcoal_hide',label: 'Weathered Gray',hex: '#4e4945' }
];

export const ACCENT_PALETTE = [
  { id: 'crimson_bandana', label: 'Bandit Crimson', hex: '#9e2624' },
  { id: 'rust_terracotta', label: 'Terracotta',     hex: '#b8502d' },
  { id: 'gold_mustard',    label: 'Gold Ochre',     hex: '#d19b38' },
  { id: 'turquoise',       label: 'Mesa Turquoise', hex: '#2f8280' },
  { id: 'cobalt_blue',     label: 'Indigo Bandana', hex: '#2a4a78' },
  { id: 'forest_pine',     label: 'Forest Green',   hex: '#2d5c40' },
  { id: 'plum_silk',       label: 'Victorian Plum', hex: '#5c2b48' },
  { id: 'cream_silk',      label: 'Ivory Silk',     hex: '#e4dac4' },
  { id: 'charcoal_silk',   label: 'Bandit Black',   hex: '#222124' },
  { id: 'saddle_accent',   label: 'Warm Leather',   hex: '#7c4827' }
];

// ============================================================================
// Starter Outfit & Default Normalization
// ============================================================================

export const STARTER_OUTFIT = Object.freeze({
  preset: 'eastern_starter',
  label: 'Eastern Traveler Linen & Canvas',

  hat: 'none',
  hatColor: '#4c3828',

  eyewear: 'none',
  neckwear: 'none',
  accentColor: '#9e2624',

  shirt: 'eastern_henley',
  shirtColor: '#dfd3bc',
  shirtTrimColor: '#bfb096',

  vest: 'none',
  vestColor: '#4a3525',

  coat: 'none',
  coatColor: '#7a634b',

  gloves: 'none',
  gloveColor: '#5c331c',

  belt: 'plain_belt',
  beltColor: '#472f1e',
  buckleColor: '#c49b52',

  pants: 'frontier_trousers',
  pantsColor: '#4c3f34',
  chapsColor: '#6b4024',

  boots: 'ankle_boots',
  bootColor: '#2f2118'
});

// ============================================================================
// 12 Complete One-Click Historical 1865 Frontier Outfits
// ============================================================================

export const OUTFIT_PRESETS = [
  {
    id: 'eastern_starter',
    label: 'Eastern Starter',
    tag: 'Default',
    outfit: { ...STARTER_OUTFIT }
  },
  {
    id: 'lone_drifter',
    label: 'Lone Drifter',
    tag: 'Duster + Chaps',
    outfit: {
      hat: 'cattleman', hatColor: '#472f1e',
      eyewear: 'none', neckwear: 'bandana_neck', accentColor: '#9e2624',
      shirt: 'eastern_henley', shirtColor: '#dfd3bc',
      vest: 'leather_vest', vestColor: '#5c331c',
      coat: 'duster_coat', coatColor: '#847b70',
      gloves: 'riding_gloves', gloveColor: '#472f1e',
      belt: 'gunbelt_single', beltColor: '#472f1e',
      pants: 'leather_chaps', pantsColor: '#344760', chapsColor: '#5c331c',
      boots: 'cowboy_spurs', bootColor: '#2f2118'
    }
  },
  {
    id: 'vaquero_rider',
    label: 'Vaquero',
    tag: 'Poncho + Sombrero',
    outfit: {
      hat: 'sombrero', hatColor: '#362319',
      eyewear: 'none', neckwear: 'bolo_tie', accentColor: '#b8502d',
      shirt: 'button_dress', shirtColor: '#e8dfcd',
      vest: 'none', vestColor: '#5e3b24',
      coat: 'frontier_poncho', coatColor: '#943c2c',
      gloves: 'gauntlet_gloves', gloveColor: '#5c331c',
      belt: 'sash_vaquero', beltColor: '#472f1e',
      pants: 'leather_chaps', pantsColor: '#333336', chapsColor: '#854626',
      boots: 'cowboy_spurs', bootColor: '#5c331c'
    }
  },
  {
    id: 'riverboat_gambler',
    label: 'Riverboat Gambler',
    tag: 'Frock + Brocade',
    outfit: {
      hat: 'gambler', hatColor: '#1c1b1d',
      eyewear: 'monocle', neckwear: 'bow_tie', accentColor: '#9e2624',
      shirt: 'striped_saloon', shirtColor: '#e8dfcd',
      vest: 'double_breasted', vestColor: '#782226',
      coat: 'frock_coat', coatColor: '#1c1b1d',
      gloves: 'none', gloveColor: '#2f2118',
      belt: 'plain_belt', beltColor: '#1b1817',
      pants: 'striped_trousers', pantsColor: '#333336', chapsColor: '#472f1e',
      boots: 'lace_brogans', bootColor: '#1b1817'
    }
  },
  {
    id: 'mountain_trapper',
    label: 'Mountain Trapper',
    tag: 'Shearling + Fur',
    outfit: {
      hat: 'coonskin', hatColor: '#5e3b24',
      eyewear: 'none', neckwear: 'scarf_trail', accentColor: '#943c2c',
      shirt: 'fringe_buckskin', shirtColor: '#b8854e',
      vest: 'sheepskin_vest', vestColor: '#854626',
      coat: 'shearling_coat', coatColor: '#5e3b24',
      gloves: 'gauntlet_gloves', gloveColor: '#472f1e',
      belt: 'bandolier', beltColor: '#472f1e',
      pants: 'woolly_chaps', pantsColor: '#4c3f34', chapsColor: '#d9cdb4',
      boots: 'moccasins', bootColor: '#854626'
    }
  },
  {
    id: 'prairie_rider',
    label: 'Prairie Rider',
    tag: 'Riding Skirt',
    outfit: {
      hat: 'pinch_front', hatColor: '#5e3b24',
      eyewear: 'none', neckwear: 'bandana_neck', accentColor: '#2f8280',
      shirt: 'plaid_flannel', shirtColor: '#943c2c',
      vest: 'leather_vest', vestColor: '#472f1e',
      coat: 'ranch_jacket', coatColor: '#b8854e',
      gloves: 'riding_gloves', gloveColor: '#5c331c',
      belt: 'gunbelt_single', beltColor: '#472f1e',
      pants: 'riding_skirt', pantsColor: '#486075', chapsColor: '#5c331c',
      boots: 'cowboy_boots', bootColor: '#5c331c'
    }
  },
  {
    id: 'frontier_pioneer',
    label: 'Frontier Pioneer',
    tag: 'Bonnet + Skirt',
    outfit: {
      hat: 'sun_bonnet', hatColor: '#e8dfcd',
      eyewear: 'none', neckwear: 'sheriff_medallion', accentColor: '#2a4a78',
      shirt: 'pioneer_blouse', shirtColor: '#e8dfcd',
      vest: 'corset_bodice', vestColor: '#541e27',
      coat: 'shawl_wrap', coatColor: '#6d7c5f',
      gloves: 'none', gloveColor: '#5c331c',
      belt: 'plain_belt', beltColor: '#472f1e',
      pants: 'pioneer_skirt', pantsColor: '#5e3b24', chapsColor: '#5c331c',
      boots: 'lace_brogans', bootColor: '#2f2118'
    }
  },
  {
    id: 'masked_outlaw',
    label: 'Masked Outlaw',
    tag: 'Dual Rig + Mask',
    outfit: {
      hat: 'pinch_front', hatColor: '#1c1b1d',
      eyewear: 'bandana_mask', neckwear: 'none', accentColor: '#9e2624',
      shirt: 'union_suit', shirtColor: '#333336',
      vest: 'leather_vest', vestColor: '#1c1b1d',
      coat: 'cape_drifter', coatColor: '#2a2422',
      gloves: 'fingerless_gloves', gloveColor: '#1b1817',
      belt: 'gunbelt_bandolier', beltColor: '#2f2118',
      pants: 'denim_work', pantsColor: '#333336', chapsColor: '#1b1817',
      boots: 'cowboy_spurs', bootColor: '#1b1817'
    }
  },
  {
    id: 'cavalry_scout',
    label: 'Cavalry Scout',
    tag: '1865 Uniform',
    outfit: {
      hat: 'cavalry_slouch', hatColor: '#23324a',
      eyewear: 'none', neckwear: 'bandana_neck', accentColor: '#d19b38',
      shirt: 'bib_front', shirtColor: '#23324a',
      vest: 'none', vestColor: '#23324a',
      coat: 'cavalry_coat', coatColor: '#23324a',
      gloves: 'gauntlet_gloves', gloveColor: '#b37a46',
      belt: 'gunbelt_single', beltColor: '#2f2118',
      pants: 'cavalry_breeches', pantsColor: '#486075', chapsColor: '#472f1e',
      boots: 'cavalry_boots', bootColor: '#1b1817'
    }
  },
  {
    id: 'victorian_gent',
    label: 'Eastern Gentlefolk',
    tag: 'Top Hat + Tails',
    outfit: {
      hat: 'top_hat', hatColor: '#1c1b1d',
      eyewear: 'round_specs', neckwear: 'cravat', accentColor: '#5c2b48',
      shirt: 'button_dress', shirtColor: '#e8dfcd',
      vest: 'tailored_vest', vestColor: '#c9ab80',
      coat: 'tailcoat', coatColor: '#23324a',
      gloves: 'riding_gloves', gloveColor: '#4e4945',
      belt: 'plain_belt', beltColor: '#1b1817',
      pants: 'striped_trousers', pantsColor: '#333336', chapsColor: '#472f1e',
      boots: 'lace_brogans', bootColor: '#1b1817'
    }
  },
  {
    id: 'frontier_scout',
    label: 'Plains Tracker',
    tag: 'Buckskin Fringe',
    outfit: {
      hat: 'headband', hatColor: '#943c2c',
      eyewear: 'none', neckwear: 'sheriff_medallion', accentColor: '#2f8280',
      shirt: 'fringe_buckskin', shirtColor: '#c9ab80',
      vest: 'none', vestColor: '#5e3b24',
      coat: 'buckskin_coat', coatColor: '#b8854e',
      gloves: 'leather_bracers', gloveColor: '#5c331c',
      belt: 'bandolier', beltColor: '#472f1e',
      pants: 'buckskin_leggings', pantsColor: '#b8854e', chapsColor: '#854626',
      boots: 'moccasins', bootColor: '#5c331c'
    }
  },
  {
    id: 'ranch_wrangler',
    label: 'Cattle Wrangler',
    tag: 'Flannel + Spurs',
    outfit: {
      hat: 'tricorn_trapper', hatColor: '#5e3b24',
      eyewear: 'tinted_specs', neckwear: 'bandana_neck', accentColor: '#2a4a78',
      shirt: 'plaid_flannel', shirtColor: '#2e4c3b',
      vest: 'quilted_vest', vestColor: '#5e3b24',
      coat: 'none', coatColor: '#7a634b',
      gloves: 'riding_gloves', gloveColor: '#854626',
      belt: 'suspenders', beltColor: '#5c331c',
      pants: 'denim_work', pantsColor: '#344760', chapsColor: '#5c331c',
      boots: 'cowboy_spurs', bootColor: '#5c331c'
    }
  }
];

// ============================================================================
// Sanitizer, Randomizer & Witness Descriptor Helpers
// ============================================================================

const validId = (list, id, fallback) => (list.some((item) => item.id === id) ? id : fallback);

export function sanitizeOutfit(raw = {}) {
  const src = { ...STARTER_OUTFIT, ...(raw || {}) };
  return {
    preset: typeof src.preset === 'string' ? src.preset : 'custom',
    label: typeof src.label === 'string' ? src.label : 'Custom Frontier Outfit',

    hat: validId(HAT_STYLES, src.hat, STARTER_OUTFIT.hat),
    hatColor: typeof src.hatColor === 'string' ? src.hatColor : STARTER_OUTFIT.hatColor,

    eyewear: validId(EYEWEAR_STYLES, src.eyewear, STARTER_OUTFIT.eyewear),
    neckwear: validId(NECKWEAR_STYLES, src.neckwear, STARTER_OUTFIT.neckwear),
    accentColor: typeof src.accentColor === 'string' ? src.accentColor : STARTER_OUTFIT.accentColor,

    shirt: validId(SHIRT_STYLES, src.shirt, STARTER_OUTFIT.shirt),
    shirtColor: typeof src.shirtColor === 'string' ? src.shirtColor : STARTER_OUTFIT.shirtColor,
    shirtTrimColor: typeof src.shirtTrimColor === 'string' ? src.shirtTrimColor : STARTER_OUTFIT.shirtTrimColor,

    vest: validId(VEST_STYLES, src.vest, STARTER_OUTFIT.vest),
    vestColor: typeof src.vestColor === 'string' ? src.vestColor : STARTER_OUTFIT.vestColor,

    coat: validId(COAT_STYLES, src.coat, STARTER_OUTFIT.coat),
    coatColor: typeof src.coatColor === 'string' ? src.coatColor : STARTER_OUTFIT.coatColor,

    gloves: validId(GLOVE_STYLES, src.gloves, STARTER_OUTFIT.gloves),
    gloveColor: typeof src.gloveColor === 'string' ? src.gloveColor : STARTER_OUTFIT.gloveColor,

    belt: validId(BELT_STYLES, src.belt, STARTER_OUTFIT.belt),
    beltColor: typeof src.beltColor === 'string' ? src.beltColor : STARTER_OUTFIT.beltColor,
    buckleColor: typeof src.buckleColor === 'string' ? src.buckleColor : STARTER_OUTFIT.buckleColor,

    pants: validId(PANTS_STYLES, src.pants, STARTER_OUTFIT.pants),
    pantsColor: typeof src.pantsColor === 'string' ? src.pantsColor : STARTER_OUTFIT.pantsColor,
    chapsColor: typeof src.chapsColor === 'string' ? src.chapsColor : STARTER_OUTFIT.chapsColor,

    boots: validId(BOOT_STYLES, src.boots, STARTER_OUTFIT.boots),
    bootColor: typeof src.bootColor === 'string' ? src.bootColor : STARTER_OUTFIT.bootColor
  };
}

export function hatTucksHairCrown(hatId) {
  const h = HAT_STYLES.find((x) => x.id === hatId);
  return Boolean(h && h.tucksHair);
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function randomizeOutfit() {
  const hat = Math.random() < 0.82 ? pick(HAT_STYLES.slice(1)).id : 'none';
  const eyewear = Math.random() < 0.34 ? pick(EYEWEAR_STYLES.slice(1)).id : 'none';
  const neckwear = eyewear === 'bandana_mask' ? 'none' : (Math.random() < 0.65 ? pick(NECKWEAR_STYLES.slice(1)).id : 'none');
  const shirt = pick(SHIRT_STYLES).id;
  const vest = Math.random() < 0.58 ? pick(VEST_STYLES.slice(1)).id : 'none';
  const coat = Math.random() < 0.68 ? pick(COAT_STYLES.slice(1)).id : 'none';
  const gloves = Math.random() < 0.55 ? pick(GLOVE_STYLES.slice(1)).id : 'none';
  const belt = pick(BELT_STYLES).id;
  const pants = pick(PANTS_STYLES).id;
  const boots = pick(BOOT_STYLES).id;

  return sanitizeOutfit({
    preset: 'custom',
    label: 'Custom Frontier Outfit',
    hat,
    hatColor: pick(CLOTH_PALETTE_MAIN).hex,
    eyewear,
    neckwear,
    accentColor: pick(ACCENT_PALETTE).hex,
    shirt,
    shirtColor: pick(CLOTH_PALETTE_MAIN).hex,
    vest,
    vestColor: pick(CLOTH_PALETTE_MAIN).hex,
    coat,
    coatColor: pick(CLOTH_PALETTE_MAIN).hex,
    gloves,
    gloveColor: pick(LEATHER_PALETTE).hex,
    belt,
    beltColor: pick(LEATHER_PALETTE).hex,
    pants,
    pantsColor: pick(CLOTH_PALETTE_MAIN).hex,
    chapsColor: pick(LEATHER_PALETTE).hex,
    boots,
    bootColor: pick(LEATHER_PALETTE).hex
  });
}

function findColorName(hex, palettes) {
  const target = String(hex || '').toLowerCase();
  for (const pal of palettes) {
    const found = pal.find((c) => c.hex.toLowerCase() === target);
    if (found) return found.label.toLowerCase();
  }
  return '';
}

const SLOT_LIST_MAP = {
  hat: HAT_STYLES,
  eyewear: EYEWEAR_STYLES,
  neckwear: NECKWEAR_STYLES,
  shirt: SHIRT_STYLES,
  vest: VEST_STYLES,
  coat: COAT_STYLES,
  gloves: GLOVE_STYLES,
  belt: BELT_STYLES,
  pants: PANTS_STYLES,
  boots: BOOT_STYLES
};

export const CONCEALMENT_LABELS = Object.freeze({
  beard: 'Beard',
  lower_face: 'Lower Face',
  scar_lower: 'Cheek/Chin Scars',
  eyes: 'Eyes',
  eye_one: 'One Eye',
  brow: 'Brow / Forehead',
  hair: 'Hair',
  hair_crown: 'Hair Crown',
  chin: 'Chin',
  neck: 'Neck',
  build: 'Build Silhouette',
  shirt: 'Shirt',
  vest: 'Vest',
  hands: 'Hands',
  pants: 'Trousers',
  legs: 'Legs'
});

/**
 * Returns the `hides` attribute array for a specific garment slot + style ID.
 */
export function getGarmentHides(slot, styleId) {
  const list = SLOT_LIST_MAP[slot];
  if (!list || !styleId || styleId === 'none') return [];
  const found = list.find((x) => x.id === styleId);
  return Array.isArray(found?.hides) ? found.hides : [];
}

/**
 * Computes the complete Set of physical & clothing traits concealed by an outfit.
 * Directly drives Witness observation filtering and disguise effectiveness.
 */
export function computeOutfitConcealment(rawOutfit) {
  const o = sanitizeOutfit(rawOutfit);
  const hidden = new Set();
  for (const [slot, list] of Object.entries(SLOT_LIST_MAP)) {
    const id = o[slot];
    if (!id || id === 'none') continue;
    const item = list.find((x) => x.id === id);
    if (item && Array.isArray(item.hides)) {
      for (let i = 0; i < item.hides.length; i++) {
        hidden.add(item.hides[i]);
      }
    }
  }
  return hidden;
}

export function formatConcealmentTags(hidesIterable) {
  const out = [];
  if (!hidesIterable) return out;
  for (const tag of hidesIterable) {
    const lbl = CONCEALMENT_LABELS[tag];
    if (lbl && !out.includes(lbl)) out.push(lbl);
  }
  return out;
}

export function findClothingColorName(hex, palettes = [CLOTH_PALETTE_MAIN, LEATHER_PALETTE, ACCENT_PALETTE]) {
  return findColorName(hex, palettes);
}

/**
 * Generates concise clothing phrases for the NPC Witness & Disguise system (AGENTS.md §2).
 * Respects garment `hides` attributes so outer coats/ponchos obscure inner vests/shirts!
 */
export function describeOutfitForWitness(rawOutfit) {
  const o = sanitizeOutfit(rawOutfit);
  const hidden = computeOutfitConcealment(o);
  const parts = [];

  if (o.eyewear === 'bandana_mask') {
    const c = findColorName(o.accentColor, [ACCENT_PALETTE, CLOTH_PALETTE_MAIN]);
    parts.push(`${c ? `${c} ` : ''}face mask`);
  } else if (o.eyewear !== 'none') {
    const ew = EYEWEAR_STYLES.find((e) => e.id === o.eyewear);
    if (ew) parts.push(ew.label.toLowerCase());
  }

  if (o.hat !== 'none') {
    const h = HAT_STYLES.find((x) => x.id === o.hat);
    const c = findColorName(o.hatColor, [CLOTH_PALETTE_MAIN, LEATHER_PALETTE]);
    if (h) parts.push(`${c ? `${c} ` : ''}${h.label.toLowerCase()}`);
  }

  if (o.coat !== 'none') {
    const ct = COAT_STYLES.find((x) => x.id === o.coat);
    const c = findColorName(o.coatColor, [CLOTH_PALETTE_MAIN, LEATHER_PALETTE]);
    if (ct) parts.push(`${c ? `${c} ` : ''}${ct.label.toLowerCase()}`);
  }
  if (o.vest !== 'none' && !hidden.has('vest')) {
    const v = VEST_STYLES.find((x) => x.id === o.vest);
    const c = findColorName(o.vestColor, [CLOTH_PALETTE_MAIN, LEATHER_PALETTE]);
    if (v) parts.push(`${c ? `${c} ` : ''}${v.label.toLowerCase()}`);
  }
  if (o.coat === 'none' && o.vest === 'none' && !hidden.has('shirt')) {
    const s = SHIRT_STYLES.find((x) => x.id === o.shirt);
    const c = findColorName(o.shirtColor, [CLOTH_PALETTE_MAIN]);
    if (s) parts.push(`${c ? `${c} ` : ''}${s.label.toLowerCase()}`);
  }

  return parts;
}
