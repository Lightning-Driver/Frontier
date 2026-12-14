// 1865 Frontier Item Catalog: Provisions, Drinks, Medical, Camp Gear, Prospector Tools, Firearms & Placer Gold
// Shared across Inventory/Hotbar, General Provisions & Assayer Shops, Campfire Cooking, and Gold Panning.

export const ITEM_CATEGORY = Object.freeze({
  GEAR: 'gear',
  FOOD: 'food',
  DRINK: 'drink',
  MEDICAL: 'medical',
  TOOL: 'tool',
  WEAPON: 'weapon',
  AMMO: 'ammo',
  VALUABLE: 'valuable'
});

export const ITEM_CATALOG = Object.freeze({
  // --- Physical Carry Gear (Packs, Holster, Shoulder Sling & Horse Saddle Scabbard) ---
  trail_pack: {
    id: 'trail_pack',
    name: 'Canvas & Leather Trail Pack',
    shortName: 'Trail Pack',
    category: ITEM_CATEGORY.GEAR,
    icon: '🎒',
    price: 10.0,
    sellPrice: 5.0,
    isPack: true,
    maxOwned: 99, // 1 on player's back + up to 2 on horse + extra packs stored in owned/rented wagons!
    description: 'Wear 1 on your back (+8 slots), strap up to 2 onto your horse (+8 each), and load extra packs into any owned or rented wagon!',
    usable: false
  },
  leather_holster: {
    id: 'leather_holster',
    name: 'Leather Gun Holster',
    shortName: 'Holster',
    category: ITEM_CATEGORY.GEAR,
    icon: '🥾',
    price: 8.0,
    sellPrice: 4.0,
    maxOwned: 2,
    isCarryGear: true,
    description: 'Tooled leather hip holster for a Revolver (choose Right or Left hip in Satchel [I]). Buy a 2nd holster to dual-wield two Revolvers!',
    usable: false
  },
  rifle_sling: {
    id: 'rifle_sling',
    name: 'Leather Shoulder Sling',
    shortName: 'Shoulder Sling',
    category: ITEM_CATEGORY.GEAR,
    icon: '🎗️',
    price: 6.0,
    sellPrice: 3.0,
    unique: true,
    isCarryGear: true,
    description: 'Diagonal leather back sling. Lets you sling a Carbine Rifle or Coach Shotgun across your back on foot.',
    usable: false
  },
  saddle_scabbard: {
    id: 'saddle_scabbard',
    name: 'Horse Saddle Scabbard',
    shortName: 'Saddle Scabbard',
    category: ITEM_CATEGORY.GEAR,
    icon: '🐎',
    price: 12.0,
    sellPrice: 6.0,
    unique: true,
    isCarryGear: true,
    description: 'Stiff leather rifle boot strapped under your horse’s right saddle fender. Holds a spare Rifle or Coach Shotgun.',
    usable: false
  },

  // --- Provisions (Food) ---
  hardtack: {
    id: 'hardtack',
    name: 'Hardtack Biscuits',
    shortName: 'Hardtack',
    category: ITEM_CATEGORY.FOOD,
    icon: '🍞',
    price: 1.5,
    sellPrice: 0.75,
    description: 'Dry trail rations that keep forever. Restores +22 Hunger (-4 Thirst).',
    usable: true,
    effects: { hunger: 22, thirst: -4, health: 2 }
  },
  jerky: {
    id: 'jerky',
    name: 'Smoked Beef Jerky',
    shortName: 'Jerky',
    category: ITEM_CATEGORY.FOOD,
    icon: '🥩',
    price: 3.0,
    sellPrice: 1.5,
    description: 'Tough, peppered frontier jerky. Restores +36 Hunger (-3 Thirst) and +5 Health.',
    usable: true,
    effects: { hunger: 36, thirst: -3, health: 5 }
  },
  salted_pork: {
    id: 'salted_pork',
    name: 'Raw Salted Pork',
    shortName: 'Raw Pork',
    category: ITEM_CATEGORY.FOOD,
    icon: '🥓',
    price: 2.5,
    sellPrice: 1.25,
    description: 'Best cooked at a campfire for a hearty meal. Raw: +16 Hunger, -6 Thirst.',
    usable: true,
    cookResult: 'cooked_pork',
    effects: { hunger: 16, thirst: -6 }
  },
  cooked_pork: {
    id: 'cooked_pork',
    name: 'Skillet-Fried Pork',
    shortName: 'Fried Pork',
    category: ITEM_CATEGORY.FOOD,
    icon: '🍖',
    price: 5.5,
    sellPrice: 3.0,
    description: 'Hot, sizzling campfire meal. Restores +58 Hunger, +14 Health & +15 Warmth.',
    usable: true,
    shopHidden: true,
    effects: { hunger: 58, health: 14, warmth: 15 }
  },
  baked_beans: {
    id: 'baked_beans',
    name: 'Tin of Frontier Beans',
    shortName: 'Beans',
    category: ITEM_CATEGORY.FOOD,
    icon: '🥫',
    price: 3.5,
    sellPrice: 1.75,
    description: 'Filling camp staple. Restores +42 Hunger, +8 Thirst & +6 Health.',
    usable: true,
    effects: { hunger: 42, thirst: 8, health: 6 }
  },

  // --- Drinks & Hydration ---
  canteen_full: {
    id: 'canteen_full',
    name: 'Brass Canteen (Water)',
    shortName: 'Canteen',
    category: ITEM_CATEGORY.DRINK,
    icon: '💧',
    price: 4.0,
    sellPrice: 2.0,
    description: 'Clean drinking water (+48 Thirst, +14 Stamina). Refill free at any river, lake, or town well.',
    usable: true,
    emptyTransform: 'canteen_empty',
    effects: { thirst: 48, stamina: 14 }
  },
  canteen_empty: {
    id: 'canteen_empty',
    name: 'Brass Canteen (Empty)',
    shortName: 'Empty Canteen',
    category: ITEM_CATEGORY.TOOL,
    icon: '🫙',
    price: 2.5,
    sellPrice: 1.0,
    description: 'Walk to any river, creek, lake, or well and press E to refill for free.',
    usable: false,
    shopHidden: true
  },
  coffee_tin: {
    id: 'coffee_tin',
    name: 'Roasted Coffee Grounds',
    shortName: 'Coffee Tin',
    category: ITEM_CATEGORY.DRINK,
    icon: '🫘',
    price: 3.0,
    sellPrice: 1.5,
    description: 'Brew over a campfire into Hot Tin Coffee for warmth and stamina.',
    usable: false,
    cookResult: 'campfire_coffee'
  },
  campfire_coffee: {
    id: 'campfire_coffee',
    name: 'Hot Tin Coffee',
    shortName: 'Hot Coffee',
    category: ITEM_CATEGORY.DRINK,
    icon: '☕',
    price: 4.0,
    sellPrice: 2.0,
    description: 'Steaming frontier coffee. Restores +34 Thirst, +32 Warmth, +30 Stamina & +8 Health.',
    usable: true,
    shopHidden: true,
    effects: { thirst: 34, warmth: 32, stamina: 30, health: 8 }
  },
  whiskey: {
    id: 'whiskey',
    name: 'Rye Whiskey Flask',
    shortName: 'Whiskey',
    category: ITEM_CATEGORY.DRINK,
    icon: '🥃',
    price: 6.0,
    sellPrice: 3.0,
    description: 'Takes the chill off a mountain night. +14 Thirst, +26 Warmth & +10 Health.',
    usable: true,
    effects: { thirst: 14, warmth: 26, health: 10 }
  },

  // --- Medical & Camp Gear ---
  bandage: {
    id: 'bandage',
    name: 'Linen Bandage',
    shortName: 'Bandage',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '🩹',
    price: 5.0,
    sellPrice: 2.5,
    size: 0.3,
    description: 'Stops active bleeding, eases arm wounds, and restores +20 Health. Combine with a Deadfall Branch to craft a Field Splint.',
    usable: true,
    effects: { stopBleeding: true, easeArm: 45, health: 20 }
  },
  field_splint: {
    id: 'field_splint',
    name: 'Wooden Field Splint',
    shortName: 'Splint',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '🪵',
    price: 4.5,
    sellPrice: 2.0,
    size: 0.7,
    description: 'Stabilizes a fractured or sprained leg, cutting limp penalty and doubling recovery speed. Can also be crafted from 1 Branch + 1 Bandage.',
    usable: true,
    effects: { splintLeg: true, health: 6 }
  },
  wooden_crutch: {
    id: 'wooden_crutch',
    name: 'Carved Trail Crutch',
    shortName: 'Crutch',
    category: ITEM_CATEGORY.TOOL,
    icon: '🦯',
    price: 7.0,
    sellPrice: 3.0,
    size: 1.6,
    unique: true,
    shopHidden: true,
    description: 'Improvised forked branch crutch (crafted from 2 Branches with a Bowie Knife). Automatically lets you walk near normal speed with a fractured leg while unarmed or using a sidearm.',
    usable: false
  },
  herbal_poultice: {
    id: 'herbal_poultice',
    name: 'Yarrow Herbal Poultice',
    shortName: 'Poultice',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '🌿',
    price: 3.5,
    sellPrice: 1.5,
    size: 0.35,
    shopHidden: true,
    description: 'Crushed wild yarrow & sage dressing. Slows/stops bleeding (-4 bleed), eases arm trauma, and restores +14 Health.',
    usable: true,
    effects: { reduceBleeding: 4.0, easeArm: 35, health: 14 }
  },
  warming_salve: {
    id: 'warming_salve',
    name: 'Pine & Tallow Warming Salve',
    shortName: 'Warm Salve',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '🧴',
    price: 5.5,
    sellPrice: 2.5,
    size: 0.4,
    description: 'Frontier apothecary salve (or crafted from Wild Herbs + Salted Pork/Steak). Restores circulation to frostbitten hands, feet, head & torso (-55 Frostbite) and warms you (+14 Warmth).',
    usable: true,
    effects: { thawFrostbite: 55, warmth: 14, health: 6 }
  },
  cooling_compress: {
    id: 'cooling_compress',
    name: 'Wet Sage Cooling Compress',
    shortName: 'Cool Cloth',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '💧',
    price: 3.0,
    sellPrice: 1.0,
    size: 0.35,
    shopHidden: true,
    description: 'Cool herbal wrap crafted from Wild Herbs + water. Rapidly relieves Heat Exhaustion / Sunstroke (-60 Heat Stress) and cools body temperature.',
    usable: true,
    effects: { coolHeat: 60, coolTemp: 14, thirst: 10 }
  },
  laudanum: {
    id: 'laudanum',
    name: 'Apothecary Tonic',
    shortName: 'Tonic',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '🧪',
    price: 12.0,
    sellPrice: 6.0,
    size: 0.9,
    description: 'Strong frontier medicine. Stops bleeding, cures limp & arm pain, thaws mild frostbite, and restores +48 Health.',
    usable: true,
    effects: { stopBleeding: true, cureLimp: true, easeArm: 100, thawFrostbite: 30, health: 48 }
  },
  camp_kit: {
    id: 'camp_kit',
    name: 'Flint & Tinder Camp Kit',
    shortName: 'Flint Kit',
    category: ITEM_CATEGORY.TOOL,
    icon: '🔥',
    price: 6.0,
    sellPrice: 3.0,
    size: 1.2,
    unique: true,
    description: 'Reusable steel striker & dry tinder box. Requires 2× Deadfall Branches (foraged near trees or riverbanks) to pitch a campfire outdoors.',
    usable: true,
    action: 'pitch_campfire'
  },
  cast_iron_pan: {
    id: 'cast_iron_pan',
    name: 'Cast-Iron Camp Skillet',
    shortName: 'Iron Skillet',
    category: ITEM_CATEGORY.TOOL,
    icon: '🍳',
    price: 7.0,
    sellPrice: 3.5,
    size: 1.6,
    unique: true,
    description: 'Heavy trail skillet set directly on campfire coals. Cooks up to 3 cuts of meat at once in ~8s (without a pan, you can still roast 1 cut slowly on a rotating stick in ~15s).',
    usable: false
  },
  tin_cup: {
    id: 'tin_cup',
    name: 'Enamel Tin Coffee Cup',
    shortName: 'Tin Cup',
    category: ITEM_CATEGORY.TOOL,
    icon: '☕',
    price: 2.5,
    sellPrice: 1.0,
    size: 0.4,
    unique: true,
    description: 'Fire-safe camp mug placed on campfire stones to boil Roasted Coffee Grounds into steaming Hot Tin Coffee (~9s).',
    usable: false
  },
  wood_branch: {
    id: 'wood_branch',
    name: 'Deadfall Branch',
    shortName: 'Branches',
    category: ITEM_CATEGORY.TOOL,
    icon: '🪵',
    price: 0.5,
    sellPrice: 0.15,
    size: 0.5,
    shopHidden: true,
    description: 'Sturdy fallen timber foraged near trees, brush, or riverbanks. Used with Flint Kit (2×) to start a campfire, or crafted into a Field Splint / Walking Crutch.',
    usable: false
  },
  wild_herbs: {
    id: 'wild_herbs',
    name: 'Wild Yarrow & Sage',
    shortName: 'Wild Herbs',
    category: ITEM_CATEGORY.MEDICAL,
    icon: '🌱',
    price: 1.0,
    sellPrice: 0.4,
    size: 0.25,
    shopHidden: true,
    description: 'Medicinal frontier herbs foraged in meadows, forests, and riverbanks. Craft into Herbal Poultices, Warming Salves, or Cooling Compresses in Satchel [I].',
    usable: true,
    effects: { reduceBleeding: 1.5, health: 5 }
  },

  // --- Prospector & Livelihood Tools ---
  gold_pan: {
    id: 'gold_pan',
    name: 'Iron Gold Pan',
    shortName: 'Gold Pan',
    category: ITEM_CATEGORY.TOOL,
    icon: '🪙',
    price: 8.0,
    sellPrice: 4.0,
    unique: true,
    description: 'Required to pan for placer gold in riverbanks, waterfalls & rich western claims.',
    usable: false
  },
  sluice_shovel: {
    id: 'sluice_shovel',
    name: "Prospector's Trench Shovel",
    shortName: 'Shovel',
    category: ITEM_CATEGORY.TOOL,
    icon: '⛏️',
    price: 18.0,
    sellPrice: 9.0,
    unique: true,
    description: 'Passive upgrade: dig deeper paydirt for +65% panning yield & higher nugget odds.',
    usable: false
  },
  hunting_knife: {
    id: 'hunting_knife',
    name: 'Frontier Bowie Knife',
    shortName: 'Bowie Knife',
    category: ITEM_CATEGORY.TOOL,
    icon: '🔪',
    price: 6.0,
    sellPrice: 3.0,
    unique: true,
    size: 0.6,
    description: 'Heavy steel camp blade. Use at a campfire or from your Satchel [I] for a rough field shave or crude haircut (visit a town Barber for proper styles).',
    usable: true,
    action: 'rough_shave'
  },
  lasso: {
    id: 'lasso',
    name: 'Hemp Lariat (Lasso)',
    shortName: 'Lasso',
    category: ITEM_CATEGORY.TOOL,
    icon: '🪢',
    price: 10.0,
    sellPrice: 5.0,
    unique: true,
    size: 1.2,
    description: 'Braided 40-foot ranch lariat. Press [L] near wild horses or cattle to rope & lead gently — or [K] to hard-yank & trip charging/fleeing cattle!',
    usable: false
  },
  branding_iron: {
    id: 'branding_iron',
    name: 'Steel Branding Iron',
    shortName: 'Branding Iron',
    category: ITEM_CATEGORY.TOOL,
    icon: '🔥',
    price: 12.0,
    sellPrice: 6.0,
    unique: true,
    size: 1.5,
    description: 'Heat in any campfire or ranch yard and press [E] near roped or calm unbranded cattle to mark them with your brand for stockyard sale.',
    usable: false
  },
  raw_steak: {
    id: 'raw_steak',
    name: 'Raw Plains Steak',
    shortName: 'Raw Steak',
    category: ITEM_CATEGORY.FOOD,
    icon: '🥩',
    price: 4.0,
    sellPrice: 2.0,
    shopHidden: true,
    size: 0.85,
    description: 'Freshly butchered buffalo or longhorn cut. Best seared over a campfire (+18 Hunger raw, -5 Thirst).',
    usable: true,
    cookResult: 'cooked_steak',
    effects: { hunger: 18, thirst: -5 }
  },
  cooked_steak: {
    id: 'cooked_steak',
    name: 'Fire-Seared Frontier Steak',
    shortName: 'Seared Steak',
    category: ITEM_CATEGORY.FOOD,
    icon: '🍖',
    price: 8.5,
    sellPrice: 4.5,
    shopHidden: true,
    size: 0.8,
    description: 'Hearty campfire-seared plains steak. Restores +68 Hunger, +22 Health, +18 Stamina & +18 Warmth.',
    usable: true,
    effects: { hunger: 68, health: 22, stamina: 18, warmth: 18 }
  },
  raw_small_game: {
    id: 'raw_small_game',
    name: 'Raw Small Game',
    shortName: 'Small Game',
    category: ITEM_CATEGORY.FOOD,
    icon: '🐇',
    price: 2.0,
    sellPrice: 1.0,
    shopHidden: true,
    size: 0.4,
    description: 'Freshly hunted jackrabbit or river duck. Roast on a stick or skillet over a campfire (+12 Hunger raw, -4 Thirst).',
    usable: true,
    cookResult: 'cooked_small_game',
    effects: { hunger: 12, thirst: -4 }
  },
  cooked_small_game: {
    id: 'cooked_small_game',
    name: 'Roasted Camp Game',
    shortName: 'Roast Game',
    category: ITEM_CATEGORY.FOOD,
    icon: '🍗',
    price: 4.5,
    sellPrice: 2.25,
    shopHidden: true,
    size: 0.35,
    description: 'Crisp fire-roasted rabbit or duck. Light emergency trail meal (+34 Hunger, +10 Health & +12 Warmth).',
    usable: true,
    effects: { hunger: 34, health: 10, warmth: 12 }
  },
  buffalo_pelt: {
    id: 'buffalo_pelt',
    name: 'Thick Buffalo Pelt',
    shortName: 'Buffalo Pelt',
    category: ITEM_CATEGORY.VALUABLE,
    icon: '🦬',
    price: 28.0,
    sellPrice: 22.0,
    shopHidden: true,
    size: 2.8,
    description: 'Heavy shaggy winter bison robe. Bulky cargo—load into Horse Packs or a Wagon and sell at any General Store Assayer ($22).',
    usable: false
  },
  cattle_hide: {
    id: 'cattle_hide',
    name: 'Longhorn Cattle Hide',
    shortName: 'Cattle Hide',
    category: ITEM_CATEGORY.VALUABLE,
    icon: '🐂',
    price: 18.0,
    sellPrice: 14.0,
    shopHidden: true,
    size: 2.2,
    description: 'Tough frontier cowhide valued by Eastern tanneries and town outfitters ($14).',
    usable: false
  },

  // --- Starter Firearms & Ammo (Gunsmith Counter) ---
  revolver_colt: {
    id: 'revolver_colt',
    name: '1865 Frontier Revolver',
    shortName: 'Revolver',
    category: ITEM_CATEGORY.WEAPON,
    icon: '🔫',
    price: 28.0,
    sellPrice: 14.0,
    maxOwned: 2,
    description: 'Six-chamber .44 single-action revolver. Own 2 Leather Holsters to carry & dual-wield a matched pair!',
    usable: false
  },
  carbine_rifle: {
    id: 'carbine_rifle',
    name: 'Lever-Action Carbine',
    shortName: 'Carbine',
    category: ITEM_CATEGORY.WEAPON,
    icon: '🎯',
    price: 46.0,
    sellPrice: 23.0,
    unique: true,
    description: 'Long-range .44-40 repeating rifle with deep iron-sight zoom and lethal stopping power.',
    usable: false
  },
  coach_shotgun: {
    id: 'coach_shotgun',
    name: 'Double-Barrel Coach Shotgun',
    shortName: 'Shotgun',
    category: ITEM_CATEGORY.WEAPON,
    icon: '💥',
    price: 36.0,
    sellPrice: 18.0,
    unique: true,
    description: 'Side-by-side 12-gauge scattergun. Devastating short-range buckshot spread and thunderous blast.',
    usable: false
  },
  ammo_revolver: {
    id: 'ammo_revolver',
    name: '.44 Revolver Cartridges (×12)',
    shortName: '.44 Ammo',
    category: ITEM_CATEGORY.AMMO,
    icon: '🔸',
    price: 4.0,
    sellPrice: 0.25,
    buyGrantQty: 12,
    description: 'Twelve .44 caliber metallic cartridges for the 1865 Frontier Revolver.',
    usable: false
  },
  ammo_rifle: {
    id: 'ammo_rifle',
    name: '.44-40 Carbine Rounds (×12)',
    shortName: 'Rifle Ammo',
    category: ITEM_CATEGORY.AMMO,
    icon: '🔹',
    price: 5.5,
    sellPrice: 0.35,
    buyGrantQty: 12,
    description: 'Twelve high-velocity long-range cartridges for the Lever-Action Carbine.',
    usable: false
  },
  ammo_shotgun: {
    id: 'ammo_shotgun',
    name: '12-Gauge Buckshot Shells (×8)',
    shortName: '12G Shells',
    category: ITEM_CATEGORY.AMMO,
    icon: '🟥',
    price: 4.5,
    sellPrice: 0.4,
    buyGrantQty: 8,
    description: 'Eight brass-base 12-gauge buckshot shells for the Double-Barrel Coach Shotgun.',
    usable: false
  },

  // --- Placer Gold & Valuables (Earned via Gold Panning, Sold at Assayer/General Store) ---
  gold_flake: {
    id: 'gold_flake',
    name: 'Placer Gold Flakes',
    shortName: 'Gold Flakes',
    category: ITEM_CATEGORY.VALUABLE,
    icon: '✨',
    price: 5.0,
    sellPrice: 3.5,
    shopHidden: true,
    description: 'Fine golden flecks washed from river sand. Sell at any General Store or Outfitters.',
    usable: false
  },
  gold_dust: {
    id: 'gold_dust',
    name: 'Vial of Gold Dust',
    shortName: 'Gold Dust',
    category: ITEM_CATEGORY.VALUABLE,
    icon: '🟨',
    price: 11.0,
    sellPrice: 8.5,
    shopHidden: true,
    description: 'A heavy pinch of pure western gold dust. Assayers pay strong coin for it.',
    usable: false
  },
  gold_nugget: {
    id: 'gold_nugget',
    name: 'Raw Gold Nugget',
    shortName: 'Gold Nugget',
    category: ITEM_CATEGORY.VALUABLE,
    icon: '🪨',
    price: 30.0,
    sellPrice: 24.0,
    shopHidden: true,
    description: 'Water-worn chunk of raw frontier gold. Worth serious money at any settlement counter.',
    usable: false
  },
  motherlode_nugget: {
    id: 'motherlode_nugget',
    name: 'Quartz-Gold Motherlode',
    shortName: 'Motherlode',
    category: ITEM_CATEGORY.VALUABLE,
    icon: '👑',
    price: 72.0,
    sellPrice: 58.0,
    shopHidden: true,
    description: 'Rare mountain headwater nugget veined with white quartz. A prospector’s dream.',
    usable: false
  }
});

export const SHOP_PROVISIONS_IDS = [
  'trail_pack',
  'hardtack',
  'jerky',
  'salted_pork',
  'baked_beans',
  'canteen_full',
  'coffee_tin',
  'whiskey',
  'bandage',
  'field_splint',
  'warming_salve',
  'laudanum',
  'camp_kit',
  'cast_iron_pan',
  'tin_cup',
  'hunting_knife',
  'lasso',
  'branding_iron',
  'gold_pan',
  'sluice_shovel'
];

export const SHOP_GUNSMITH_IDS = [
  'leather_holster',
  'rifle_sling',
  'saddle_scabbard',
  'revolver_colt',
  'carbine_rifle',
  'coach_shotgun',
  'ammo_revolver',
  'ammo_rifle',
  'ammo_shotgun'
];

export const GOLD_ITEM_IDS = [
  'gold_flake',
  'gold_dust',
  'gold_nugget',
  'motherlode_nugget',
  'buffalo_pelt',
  'cattle_hide'
];

export function formatMoney(amount) {
  const n = Number(amount) || 0;
  return `$${n.toFixed(2)}`;
}

const ITEM_SIZES = Object.freeze({
  hardtack: 0.35,
  jerky: 0.35,
  coffee_beans: 0.4,
  bandage: 0.3,
  ammo_revolver: 0.06,
  ammo_rifle: 0.06,
  ammo_shotgun: 0.08,
  raw_pork: 0.85,
  cooked_pork: 0.8,
  tonic: 0.9,
  whiskey: 1.2,
  canteen_full: 2.2,
  canteen_empty: 2.2,
  gold_pan: 2.5,
  camp_kit: 3.0,
  sluice_shovel: 3.5,
  trench_shovel: 3.5,
  gold_flake: 0.2,
  gold_dust: 0.45,
  gold_nugget: 1.4,
  motherlode_nugget: 3.2
});

export function getItemSize(itemId) {
  if (ITEM_CATALOG[itemId]?.size !== undefined) return ITEM_CATALOG[itemId].size;
  return ITEM_SIZES[itemId] ?? 1.0;
}

export function getItemDef(itemId) {
  return ITEM_CATALOG[itemId] || null;
}
