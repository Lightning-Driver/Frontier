import * as THREE from 'three';
import { getAshfordCreekCenterX, getTerrainHeight } from '../terrain.js';
import { createVillageMaterialLibrary } from '../textures.js';
import {
  addBox,
  addInteriorWall,
  addLadder,
  addLantern,
  addStaircase,
  addWalkableFloor,
  addWorldCollider,
  createEnterableBuilding
} from './buildingHelpers.js';
import {
  addBarberPole,
  addBarberStation,
  addBarrel,
  addBed,
  addCampfire,
  addChair,
  addCounter,
  addCoveredWagon,
  addCrate,
  addDresser,
  addHitchingPost,
  addJailCell,
  addNightstand,
  addOutfitterWardrobe,
  addPiano,
  addPotbellyStove,
  addStockedShelf,
  addTableAndChairs,
  registerBarberShopInteractable,
  registerOutfitterShopInteractable,
  registerProvisionsShopInteractable,
  registerWantedBoardInteractable
} from './interiorProps.js';
import {
  addCargoCluster,
  addFlourSacks,
  addHandcart,
  addHayBaleCluster,
  addIndustrialOreCart,
  addMaritimeGear,
  addNoticeBoard,
  addTimberStack,
  addWaterTrough,
  addWheelbarrow,
  addWoodenBench
} from './streetProps.js';
import { addCaravanStagingYard, addCobblestoneRoad } from './easternArchitecture.js';

/**
 * Reusable 4-building Western Frontier / Regional Settlement builder with 9 distinct per-town
 * architectural themes, mirrored/staggered layouts, localized signage, and signature landmarks.
 */
export function buildWesternSettlement(scene, lighting, colliders = [], {
  originX = -265,
  originZ = 0,
  name = 'Ashford Creek',
  settlementId = 'ashford_creek',
  mats = null,
  walkableSurfaces = [],
  ladders = [],
  animatedFlames = [],
  interactables = [],
  includeBridge = true,
  creekCenterXFn = getAshfordCreekCenterX
} = {}) {
  const m = mats || createVillageMaterialLibrary(lighting);
  const villageGroup = new THREE.Group();
  const wx = (lx) => originX + lx;
  const wz = (lz) => originZ + lz;
  const wy = (lx, lz) => getTerrainHeight(originX + lx, originZ + lz);

  const presets = {
    ashford_creek: {
      archetype: 'frontier_classic',
      xFlip: 1, zSpread: 1.0,
      roofStyle: 'pitched', falseFront: true, falseFrontH: 1.6,
      roofMat: m.shingles, porchMat: m.woodWeathered,
      storeWall: m.woodWarm, storeTrim: m.woodDark, storeTitle: 'FRONTIER OUTFITTERS', storeSub: 'PROVISIONS · GEAR · AMMO',
      saloonWall: m.woodRed, saloonTrim: m.woodDark, saloonTitle: 'THE PINE & SPUR', saloonSub: 'SALOON · HOTEL · ROOMS',
      marshalWall: m.woodClapboard, marshalTrim: m.woodDark, marshalTitle: 'MARSHAL OFFICE', marshalSub: 'LAW · JAIL · BOUNTIES',
      smithyWall: m.woodWeathered, smithyTitle: 'SMITHY & STABLES', smithySub: 'SHOEING · HORSES · HAYLOFT'
    },
    saltmarsh_landing: {
      archetype: 'coastal_village',
      xFlip: -1, zSpread: 1.06,
      roofStyle: 'pitched', falseFront: false, falseFrontH: 0,
      roofMat: m.slateRoof, porchMat: m.woodWeathered,
      storeWall: m.woodWhite, storeTrim: m.woodBlueClapboard, storeTitle: 'SALTMARSH CHANDLERY', storeSub: 'NETS · TACKLE · SEA PROVISIONS',
      saloonWall: m.woodBlueClapboard, saloonTrim: m.woodWhite, saloonTitle: 'THE BRINY ANCHOR INN', saloonSub: 'HARBOR TAVERN · ROOMS · CHOWDER',
      marshalWall: m.woodSageClapboard, marshalTrim: m.woodWhite, marshalTitle: 'HARBOR CONSTABLE', marshalSub: 'COASTAL LAW · HOLDING CELL',
      smithyWall: m.woodBlueClapboard, smithyTitle: 'BOATWRIGHT & SMITHY', smithySub: 'SKIFFS · ANCHORS · HORSES',
      signColors: { bg: '#162835', border: '#dfd0a8', text: '#f6f2e8' }
    },
    kingsford: {
      archetype: 'estuary_town',
      xFlip: 1, zSpread: 1.16,
      roofStyle: 'flat_parapet', falseFront: true, falseFrontH: 1.4,
      roofMat: m.slateRoof, porchMat: m.limestone,
      storeWall: m.brickRed, storeTrim: m.limestone, storeTitle: 'KINGSFORD DRY GOODS', storeSub: 'ESTUARY TRADE · PROVISIONS',
      saloonWall: m.brickBrown, saloonTrim: m.limestone, saloonTitle: "THE FERRYMAN'S TAVERN", saloonSub: 'COACHING INN · DINING · SPIRITS',
      marshalWall: m.limestone, marshalTrim: m.stone, marshalTitle: 'KINGSFORD MAGISTRATE', marshalSub: 'COUNTY COURT · JAIL',
      smithyWall: m.brickRed, smithyTitle: 'KINGSFORD CARRIAGE HOUSE', smithySub: 'FERRY COACHES · FARRIER',
      signColors: { bg: '#1e242b', border: '#dab462', text: '#f7eedc' }
    },
    millfield: {
      archetype: 'farmstead_mill',
      xFlip: -1, zSpread: 1.04,
      roofStyle: 'pitched', falseFront: false, falseFrontH: 0,
      roofMat: m.shingles, porchMat: m.woodWeathered,
      storeWall: m.woodWarm, storeTrim: m.woodDark, storeTitle: 'MILLFIELD FEED & GRAIN', storeSub: 'FLOUR · SEED · FARM TOOLS',
      saloonWall: m.woodClapboard, saloonTrim: m.woodRed, saloonTitle: 'THE HARVEST INN', saloonSub: 'TAVERN · HOT MEALS · BOARDING',
      marshalWall: m.brickBrown, marshalTrim: m.woodDark, marshalTitle: 'COUNTY CONSTABLE', marshalSub: 'RURAL PEACE · JAIL',
      smithyWall: m.woodRed, smithyTitle: 'MILLFIELD BARN & FORGE', smithySub: 'PLOWS · DRAFT HORSES · SHOEING'
    },
    briggs_ferry: {
      archetype: 'timber_town',
      xFlip: 1, zSpread: 1.08,
      roofStyle: 'pitched', falseFront: false, falseFrontH: 0,
      roofMat: m.slateRoof, porchMat: m.woodPineLog,
      storeWall: m.woodPineLog, storeTrim: m.woodDark, storeTitle: 'BRIGGS TRADING CO.', storeSub: 'FURS · TIMBER GEAR · AMMO',
      saloonWall: m.woodPineLog, saloonTrim: m.woodWarm, saloonTitle: 'THE TIMBERWOLF TAVERN', saloonSub: 'LOGGERS INN · WHISKEY · BUNKS',
      marshalWall: m.stone, marshalTrim: m.woodDark, marshalTitle: 'NORTHWOODS RANGER', marshalSub: 'TIMBERLANDS LAW · JAIL',
      smithyWall: m.woodPineLog, smithyTitle: 'TIMBERLINE LIVERY', smithySub: 'LOGGING TEAMS · AXES · FORGE',
      signColors: { bg: '#1e251c', border: '#c9a66b', text: '#f2e8d4' }
    },
    pine_hollow: {
      archetype: 'timber_outpost',
      xFlip: -1, zSpread: 0.98,
      roofStyle: 'pitched', falseFront: true, falseFrontH: 1.4,
      roofMat: m.shingles, porchMat: m.woodWeathered,
      storeWall: m.woodWeathered, storeTrim: m.woodDark, storeTitle: 'PINE HOLLOW SUTLER', storeSub: 'OUTPOST SUPPLY · RATIONS · ARMS',
      saloonWall: m.woodPineLog, saloonTrim: m.woodDark, saloonTitle: 'THE TRAILBLAZER SALOON', saloonSub: 'WAYSTATION · ROOMS · DRINKS',
      marshalWall: m.stone, marshalTrim: m.woodDark, marshalTitle: 'OUTPOST MARSHAL', marshalSub: 'GARRISON JAIL · BOUNTIES',
      smithyWall: m.woodPineLog, smithyTitle: 'CAVALRY STABLES', smithySub: 'MOUNTS · SADDLERY · IRONWORK'
    },
    prairie_crossing: {
      archetype: 'plains_cattle_town',
      xFlip: 1, zSpread: 1.24, // Wide Great Plains cattle-drive main street!
      roofStyle: 'pitched', falseFront: true, falseFrontH: 2.1,
      roofMat: m.shingles, porchMat: m.woodWeathered,
      storeWall: m.woodClapboard, storeTrim: m.woodDark, storeTitle: 'PRAIRIE CARAVAN SUPPLY', storeSub: 'WAGONS · WATER · TRAIL PROVISIONS',
      saloonWall: m.woodWarm, saloonTrim: m.woodRed, saloonTitle: 'THE GOLDEN SPUR SALOON', saloonSub: 'CATTLEMEN HOTEL · CARDS · BAR',
      marshalWall: m.woodWeathered, marshalTrim: m.woodDark, marshalTitle: 'PLAINS MARSHAL', marshalSub: 'CATTLE LAW · BOUNTIES · JAIL',
      smithyWall: m.woodRed, smithyTitle: 'LONGHORN LIVERY', smithySub: 'MUSTANGS · BRANDING · WAGONS'
    },
    dusty_gulch: {
      archetype: 'badlands_adobe',
      xFlip: -1, zSpread: 1.14,
      roofStyle: 'flat_parapet', falseFront: true, falseFrontH: 1.35,
      roofMat: m.adobeOchre, porchMat: m.woodWeathered,
      storeWall: m.adobeOchre, storeTrim: m.woodDark, storeTitle: 'GULCH TRADING POST', storeSub: 'CANTEENS · AMMO · DESERT GEAR',
      saloonWall: m.adobeWarm, saloonTrim: m.woodDark, saloonTitle: 'CANTINA DEL SOL', saloonSub: 'MESCAL · ROOMS · FARO TABLES',
      marshalWall: m.sandstone, marshalTrim: m.woodDark, marshalTitle: 'BADLANDS SHERIFF', marshalSub: 'TERRITORY JAIL · WANTED',
      smithyWall: m.adobeWarm, smithyTitle: 'CANYON CORRAL & SMITHY', smithySub: 'HORSES · MULES · IRONWORK',
      signColors: { bg: '#3c1e14', border: '#e3b062', text: '#fae8cc' }
    },
    silverpeak: {
      archetype: 'mining_boomtown',
      xFlip: 1, zSpread: 0.96,
      roofStyle: 'pitched', falseFront: true, falseFrontH: 1.5,
      roofMat: m.corrugatedIron, porchMat: m.woodWeathered,
      storeWall: m.corrugatedIron, storeTrim: m.woodDark, storeTitle: 'SILVERPEAK ASSAY & SUPPLY', storeSub: 'GOLD BUYER · PICKS · BLASTING',
      saloonWall: m.woodPineLog, saloonTrim: m.woodWarm, saloonTitle: 'THE MOTHERLODE SALOON', saloonSub: 'MINERS HOTEL · WHISKEY · GOLD',
      marshalWall: m.stone, marshalTrim: m.woodDark, marshalTitle: 'MINING CAMP MARSHAL', marshalSub: 'CLAIM LAW · JAIL · VAULT',
      smithyWall: m.corrugatedIron, smithyTitle: 'MULE PACK & SMITHY', smithySub: 'ORE CARTS · PICKS · PACK MULES',
      signColors: { bg: '#202428', border: '#e2bc63', text: '#f6eed8' }
    }
  };
  const cfg = presets[settlementId] || presets.ashford_creek;
  const xf = cfg.xFlip;
  const zs = cfg.zSpread;

  // Kingsford gets a neat colonial cobblestone town square!
  if (cfg.archetype === 'estuary_town') {
    const cY = wy(0, 0);
    addCobblestoneRoad(villageGroup, m, walkableSurfaces, {
      x: wx(0), y: cY, z: wz(0), width: 11.5, length: 58, rotY: Math.PI / 2, hasCurbs: true
    });
  }

  // =========================================================================
  // 1. GENERAL STORE & OUTFITTERS
  // =========================================================================
  {
    const bx = wx(-11.5 * xf);
    const bz = wz(-12.2 * zs);
    const by = getTerrainHeight(bx, bz);
    const b = createEnterableBuilding({
      width: 10.4,
      depth: 9.4,
      wallHeight: 3.7,
      porchDepth: 2.2,
      wallMat: cfg.storeWall,
      trimMat: cfg.storeTrim,
      roofMat: cfg.roofMat,
      porchMat: cfg.porchMat,
      roofStyle: cfg.roofStyle,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: bx,
      y: by,
      z: bz,
      rotY: 0,
      falseFront: cfg.falseFront,
      falseFrontHeight: cfg.falseFrontH,
      signTitle: cfg.storeTitle,
      signSubtitle: cfg.storeSub,
      signColors: cfg.signColors || null,
      windows: {
        back: [-2.6, 2.2],
        left: [-3.0, 1.9],
        right: [-3.0, 1.9]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    addInteriorWall(g, m, colliders, {
      x: 0, y: fy, z: -1.2, length: 10.0, height: b.wallHeight, axis: 'x',
      hasDoor: true, doorOffset: -2.4, doorWidth: 1.35, wallMat: m.woodClapboard
    });

    addCounter(g, m, 1.8, fy, 0.3, { length: 4.5, depth: 0.84, hasScale: true, colliders });
    addStockedShelf(g, m, 2.2, fy, -0.78, { width: 4.4, style: 'store', colliders });
    addStockedShelf(g, m, -4.65, fy, 1.6, { width: 3.8, rotY: Math.PI / 2, style: 'store', colliders });
    addStockedShelf(g, m, 4.65, fy, 2.2, { width: 3.2, rotY: -Math.PI / 2, style: 'store', colliders });
    addPotbellyStove(g, m, lighting, -3.6, fy, 3.6, { colliders });
    addBarrel(g, m, -3.7, fy, 0.0, { colliders });
    addBarrel(g, m, -3.7, fy, -0.7, { colliders });
    addBox(g, 2.8, 0.025, 2.0, m.rugRed, 0.1, fy + 0.07, 2.2, { cast: false });
    addOutfitterWardrobe(g, m, -2.55, fy, 0.65, { rotY: 0.62, colliders });
    registerOutfitterShopInteractable(interactables, g, {
      id: `outfitter_${settlementId}`,
      title: cfg.storeTitle || `${name} Outfitters`,
      settlementName: name,
      localX: -1.8,
      localY: fy,
      localZ: 1.4,
      standLocalX: 0.1,
      standLocalY: fy,
      standLocalZ: 2.2,
      localFaceYaw: 0,
      radius: 2.6
    });
    registerProvisionsShopInteractable(interactables, g, {
      id: `provisions_${settlementId}`,
      title: `${cfg.storeTitle || name} Provisions & Assayer`,
      settlementName: name,
      localX: 1.8,
      localY: fy,
      localZ: 1.3,
      radius: 2.7
    });

    addLantern(g, m, lighting, 0, fy + b.wallHeight - 0.55, -2.9, { intensity: 10, distance: 12, alwaysOn: true });
    addBed(g, m, -3.7, fy, -3.3, { rotY: 0, blanketMat: m.clothGreen, colliders });
    addNightstand(g, m, -2.6, fy, -4.1, { colliders });
    addTableAndChairs(g, m, 0.8, fy, -3.4, { chairs: 1, round: false, width: 1.5, depth: 0.82, colliders });
    addStockedShelf(g, m, 3.3, fy, -4.25, { width: 2.6, style: 'books', colliders });
    addCrate(g, m, 4.2, fy, -2.4, { size: 0.78, rotY: 0.15, colliders });
    addCrate(g, m, 3.3, fy, -2.2, { size: 0.68, rotY: -0.2, colliders });
    addBox(g, 2.2, 0.025, 1.6, m.rugBlue, -0.5, fy + 0.07, -3.1, { cast: false });

    addBarrel(g, m, -3.9, fy, 5.6, { colliders });
    addCrate(g, m, 3.8, fy, 5.5, { size: 0.74, rotY: 0.15, colliders });
    addHitchingPost(villageGroup, m, bx + 2.8, by, bz + 8.0, 0, { colliders, interactables, title: 'General Store Hitching Post' });
    villageGroup.add(g);
  }

  // =========================================================================
  // 2. TWO-STORY SALOON & HOTEL
  // =========================================================================
  {
    const bx = wx(7.5 * xf);
    const bz = wz(-13.0 * zs);
    const by = getTerrainHeight(bx, bz);
    const stairX = 5.45;
    const stairZ = 0.4;
    const stairW = 1.65;
    const stairRun = 5.0;

    const b = createEnterableBuilding({
      width: 13.8,
      depth: 11.0,
      wallHeight: 3.8,
      secondStoryHeight: 3.3,
      porchDepth: 2.4,
      wallMat: cfg.saloonWall,
      trimMat: cfg.saloonTrim,
      roofMat: cfg.roofMat,
      porchMat: cfg.porchMat,
      roofStyle: cfg.roofStyle,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: bx,
      y: by,
      z: bz,
      rotY: 0,
      falseFront: cfg.falseFront,
      falseFrontHeight: cfg.falseFrontH,
      secondStory: true,
      stairCutout: { x: stairX, z: stairZ, w: stairW + 0.35, d: stairRun },
      signTitle: cfg.saloonTitle,
      signSubtitle: cfg.saloonSub,
      signColors: cfg.signColors || null,
      keepLitAtNight: true,
      windows: {
        back: [-4.2, 4.2],
        left: [-3.6, 1.8],
        right: [-3.6, 2.2],
        upperBack: [-4.0, 0.2, 4.4],
        upperLeft: [-2.6, 2.7],
        upperRight: [-2.6, 2.6]
      },
      openFrontDoors: 'saloon'
    });
    const g = b.group;
    const fy = b.floorY;
    const uy = b.upperY;

    addInteriorWall(g, m, colliders, {
      x: -4.2, y: fy, z: -2.0, length: 5.2, height: b.wallHeight, axis: 'x',
      hasDoor: true, doorOffset: 1.3, doorWidth: 1.3, wallMat: m.woodWeathered
    });
    addInteriorWall(g, m, colliders, {
      x: -1.6, y: fy, z: -3.65, length: 3.3, height: b.wallHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodWeathered
    });

    addCounter(g, m, 1.3, fy, -3.2, { length: 5.2, depth: 0.9, isBar: true, colliders });
    addStockedShelf(g, m, 1.3, fy, -5.0, { width: 5.0, style: 'bar', colliders });

    addTableAndChairs(g, m, -3.8, fy, 1.6, { chairs: 4, round: true, colliders });
    addTableAndChairs(g, m, 0.8, fy, 1.9, { chairs: 4, round: true, colliders });
    addPiano(g, m, -6.1, fy, -0.3, { rotY: Math.PI / 2, colliders });
    addPotbellyStove(g, m, lighting, -5.7, fy, 4.1, { colliders });
    addBox(g, 4.4, 0.025, 2.8, m.rugRed, -0.8, fy + 0.07, 1.5, { cast: false });

    addLantern(g, m, lighting, -4.2, fy + 3.0, -3.6, { intensity: 6, distance: 5.5, alwaysOn: true });
    addBarrel(g, m, -5.9, fy, -4.4, { colliders });
    addBarrel(g, m, -5.1, fy, -4.5, { colliders });
    addCrate(g, m, -5.8, fy, -3.2, { size: 0.78, colliders });
    addTableAndChairs(g, m, -3.3, fy, -4.4, { chairs: 0, round: false, width: 1.7, depth: 0.85, colliders });

    addStaircase(g, m, colliders, walkableSurfaces, {
      x: stairX, y: fy, z: stairZ, width: stairW, runLength: stairRun, riseHeight: uy - fy,
      steps: 14, rotY: 0, leftRail: true, rightRail: false
    });

    addLantern(g, m, lighting, 0.0, uy + b.secondStoryHeight - 0.55, 0.5, {
      intensity: 11, distance: 13, alwaysOn: true, castShadow: true
    });
    addBox(g, 1.6, 0.025, 7.2, m.rugRed, 0.0, uy + 0.025, 0.4, { cast: false });

    const railX = stairX - stairW / 2 - 0.16;
    addBox(g, 0.1, 1.0, stairRun + 0.1, m.woodDark, railX, uy + 0.5, stairZ);
    addWorldCollider(colliders, g, railX, uy + 0.6, stairZ, 0.18, 1.15, stairRun + 0.1);
    addBox(g, 2.2, 1.0, 0.1, m.woodDark, stairX + 0.05, uy + 0.5, stairZ + stairRun / 2 + 0.06);
    addWorldCollider(colliders, g, stairX + 0.05, uy + 0.6, stairZ + stairRun / 2 + 0.06, 2.2, 1.15, 0.18);

    // Room 1
    addInteriorWall(g, m, colliders, {
      x: -1.2, y: uy, z: 2.75, length: 5.2, height: b.secondStoryHeight, axis: 'z',
      hasDoor: true, doorOffset: -0.9, doorWidth: 1.25, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: -3.95, y: uy, z: 0.2, length: 5.6, height: b.secondStoryHeight, axis: 'x',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addBed(g, m, -5.5, uy, 3.6, { rotY: Math.PI / 2, blanketMat: m.clothRed, colliders });
    addNightstand(g, m, -6.1, uy, 2.3, { rotY: Math.PI / 2, colliders });
    addDresser(g, m, -3.5, uy, 0.65, { hasWashbasin: true, colliders });
    addChair(g, m, -2.5, uy, 4.3, Math.PI, { colliders });
    addBox(g, 2.0, 0.025, 1.5, m.rugBlue, -3.5, uy + 0.025, 2.8, { cast: false });

    // Room 2
    addInteriorWall(g, m, colliders, {
      x: -1.2, y: uy, z: -2.55, length: 5.6, height: b.secondStoryHeight, axis: 'z',
      hasDoor: true, doorOffset: 1.1, doorWidth: 1.25, wallMat: m.woodClapboard
    });
    addBed(g, m, -5.5, uy, -3.8, { rotY: Math.PI / 2, blanketMat: m.clothGreen, colliders });
    addNightstand(g, m, -6.1, uy, -2.5, { rotY: Math.PI / 2, colliders });
    addDresser(g, m, -3.6, uy, -4.85, { hasWashbasin: true, colliders });
    addTableAndChairs(g, m, -3.2, uy, -1.3, { chairs: 1, round: true, hasProps: false, colliders });
    addBox(g, 2.0, 0.025, 1.5, m.rugRed, -3.8, uy + 0.025, -2.6, { cast: false });

    // Room 3
    addInteriorWall(g, m, colliders, {
      x: 1.2, y: uy, z: 3.0, length: 4.7, height: b.secondStoryHeight, axis: 'z',
      hasDoor: true, doorOffset: -0.9, doorWidth: 1.25, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: 2.825, y: uy, z: 0.7, length: 3.45, height: b.secondStoryHeight, axis: 'x',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: 4.45, y: uy, z: 3.0, length: 4.7, height: b.secondStoryHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addBed(g, m, 3.1, uy, 3.6, { rotY: Math.PI, blanketMat: m.clothCream, colliders });
    addDresser(g, m, 3.3, uy, 1.2, { hasWashbasin: false, colliders });
    addBox(g, 1.5, 0.025, 1.4, m.rugBlue, 2.4, uy + 0.025, 2.6, { cast: false });

    addStockedShelf(g, m, 2.4, uy, -5.0, { width: 2.6, style: 'books', colliders });
    addChair(g, m, 0.5, uy, -4.5, 0, { colliders });

    addHitchingPost(villageGroup, m, bx - 3.6, by, bz + 8.8, 0, { colliders, interactables, title: 'Saloon Hitching Post' });
    villageGroup.add(g);
  }

  // =========================================================================
  // 3. MARSHAL OFFICE & JAIL
  // =========================================================================
  {
    const bx = wx(-11.0 * xf);
    const bz = wz(12.0 * zs);
    const by = getTerrainHeight(bx, bz);
    const b = createEnterableBuilding({
      width: 9.8,
      depth: 8.6,
      wallHeight: 3.5,
      porchDepth: 1.9,
      wallMat: cfg.marshalWall,
      trimMat: cfg.marshalTrim,
      roofMat: cfg.roofMat,
      porchMat: cfg.porchMat,
      roofStyle: cfg.roofStyle,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: bx,
      y: by,
      z: bz,
      rotY: Math.PI,
      falseFront: cfg.falseFront,
      falseFrontHeight: Math.max(1.2, cfg.falseFrontH - 0.2),
      signTitle: cfg.marshalTitle,
      signSubtitle: cfg.marshalSub,
      signColors: cfg.signColors || null,
      windows: {
        back: [-2.8, 0.8, 3.3],
        left: [-2.4, 2.0],
        right: [-2.4, 2.0]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    addInteriorWall(g, m, colliders, {
      x: -0.6, y: fy, z: -2.4, length: 3.7, height: b.wallHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodWeathered
    });
    addInteriorWall(g, m, colliders, {
      x: -2.7, y: fy, z: -0.55, length: 4.2, height: b.wallHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.7, doorWidth: 1.25, wallMat: m.woodWeathered
    });

    addTableAndChairs(g, m, -2.4, fy, 1.8, { chairs: 1, round: false, width: 1.7, depth: 0.9, colliders });
    addStockedShelf(g, m, -4.35, fy, 1.5, { width: 2.2, rotY: Math.PI / 2, style: 'books', colliders });
    addPotbellyStove(g, m, lighting, 3.6, fy, 3.1, { colliders });
    addBox(g, 0.08, 1.2, 1.8, m.woodWarm, 4.7, fy + 1.85, 1.3);
    addBox(g, 0.09, 0.42, 0.30, m.clothCream, 4.66, fy + 1.98, 0.9);
    addBox(g, 0.09, 0.42, 0.30, m.clothCream, 4.66, fy + 1.84, 1.45);
    addBox(g, 0.09, 0.42, 0.30, m.clothCream, 4.66, fy + 1.92, 1.92);
    addBox(g, 2.2, 0.025, 1.6, m.rugBlue, -1.6, fy + 0.07, 2.2, { cast: false });

    addLantern(g, m, lighting, 2.0, fy + b.wallHeight - 0.5, -1.4, { intensity: 9, distance: 10, alwaysOn: true });
    addJailCell(g, m, 0.75, fy, -2.65, { width: 2.6, depth: 2.8, height: b.wallHeight, rightBars: true, colliders });
    addJailCell(g, m, 3.35, fy, -2.65, { width: 2.6, depth: 2.8, height: b.wallHeight, colliders });

    addBed(g, m, -3.7, fy, -2.9, { rotY: 0, blanketMat: m.clothRed, colliders });
    addDresser(g, m, -2.1, fy, -3.75, { hasWashbasin: true, colliders });
    villageGroup.add(g);
  }

  // =========================================================================
  // 4. BLACKSMITH & LIVERY STABLES
  // =========================================================================
  {
    const bx = wx(7.5 * xf);
    const bz = wz(12.2 * zs);
    const by = getTerrainHeight(bx, bz);
    const b = createEnterableBuilding({
      width: 11.8,
      depth: 9.2,
      wallHeight: 5.2,
      porchDepth: 0,
      hasWoodFloor: false,
      hasCeilingBeams: true,
      doorWidth: 4.2,
      doorHeight: 3.4,
      wallMat: cfg.smithyWall,
      trimMat: m.woodDark,
      roofMat: cfg.roofMat,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: bx,
      y: by,
      z: bz,
      rotY: Math.PI,
      falseFront: false,
      signTitle: cfg.smithyTitle,
      signSubtitle: cfg.smithySub,
      signColors: cfg.signColors || null,
      windows: {
        back: [-3.8, 1.2, 4.0],
        left: [-2.5, 2.2],
        right: [-2.5, 2.2]
      },
      openFrontDoors: 'barn'
    });
    const g = b.group;
    const fy = b.floorY;

    addBox(g, 2.0, 1.05, 1.45, m.stone, -4.3, fy + 0.52, 2.7);
    addBox(g, 0.95, 3.4, 0.95, m.stone, -4.3, fy + 2.7, 2.95);
    addWorldCollider(colliders, g, -4.3, fy + 0.7, 2.7, 2.1, 1.5, 1.55);
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: new THREE.Color(0xff420a),
      emissiveIntensity: 2.6,
      roughness: 0.6
    });
    addBox(g, 1.0, 0.14, 0.72, coalMat, -4.3, fy + 1.08, 2.55);

    if (lighting && lighting.registerVirtualLight) {
      const anchor = new THREE.Object3D();
      anchor.position.set(-4.3, fy + 1.55, 2.2);
      g.add(anchor);
      lighting.registerVirtualLight(anchor, {
        color: 0xff6620, baseIntensity: 14, distance: 14, flickerSpeed: 10, flickerAmp: 0.25, alwaysOn: true
      });
    }

    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.65, 8), m.woodDark);
    stump.position.set(-2.2, fy + 0.32, 1.9);
    g.add(stump);
    addBox(g, 0.72, 0.24, 0.30, m.iron, -2.2, fy + 0.78, 1.9);
    addWorldCollider(colliders, g, -2.2, fy + 0.5, 1.9, 0.8, 1.0, 0.7);
    addBarrel(g, m, -3.1, fy, 1.0, { colliders });

    addStockedShelf(g, m, -4.0, fy, -4.1, { width: 3.0, style: 'store', colliders });
    addCrate(g, m, -5.0, fy, -2.4, { size: 0.78, colliders });
    addBarrel(g, m, -2.6, fy, -3.5, { colliders });

    for (const sx of [0.2, 2.2, 4.1]) {
      addBox(g, 0.16, 1.55, 3.2, m.woodDark, sx, fy + 0.78, -2.7);
      addWorldCollider(colliders, g, sx, fy + 0.78, -2.7, 0.22, 1.55, 3.2);
    }
    addBox(g, 1.1, 0.62, 0.74, m.hay, 1.2, fy + 0.31, -3.6, { rotY: 0.12 });
    addBox(g, 1.05, 0.58, 0.70, m.hay, 3.1, fy + 0.29, -3.5, { rotY: -0.18 });
    addBox(g, 1.05, 0.58, 0.70, m.hay, 4.9, fy + 0.29, -3.5, { rotY: 0.1 });
    addBox(g, 0.98, 0.58, 0.70, m.hay, 4.7, fy + 0.29, 2.3, { rotY: 0.32 });
    addWorldCollider(colliders, g, 4.7, fy + 0.3, 2.3, 1.0, 0.6, 0.75);

    const loftY = fy + 2.75;
    const loftW = 6.2;
    const loftD = 4.6;
    const loftX = 2.6;
    const loftZ = -2.1;
    addBox(g, 0.22, 2.75, 0.22, m.woodDark, loftX - loftW / 2 + 0.12, fy + 1.37, loftZ + loftD / 2 - 0.12);
    addBox(g, 0.22, 2.75, 0.22, m.woodDark, loftX + loftW / 2 - 0.12, fy + 1.37, loftZ + loftD / 2 - 0.12);
    addWorldCollider(colliders, g, loftX - loftW / 2 + 0.12, fy + 1.37, loftZ + loftD / 2 - 0.12, 0.28, 2.75, 0.28);
    addBox(g, loftW, 0.18, loftD, m.woodFloor, loftX, loftY, loftZ);
    addWalkableFloor(walkableSurfaces, g, loftX, loftZ, loftW, loftD, loftY + 0.09);
    addBox(g, 4.2, 0.09, 0.09, m.woodDark, loftX + 0.9, loftY + 0.92, loftZ + loftD / 2 - 0.08);
    addBox(g, 4.2, 0.07, 0.07, m.woodDark, loftX + 0.9, loftY + 0.48, loftZ + loftD / 2 - 0.08);
    addWorldCollider(colliders, g, loftX + 0.9, loftY + 0.55, loftZ + loftD / 2 - 0.08, 4.2, 1.0, 0.18);
    addBox(g, 1.15, 0.64, 0.76, m.hay, 4.6, loftY + 0.41, -3.5, { rotY: 0.14 });
    addBox(g, 1.10, 0.62, 0.74, m.hay, 4.5, loftY + 1.04, -3.4, { rotY: -0.22 });
    addBox(g, 1.10, 0.62, 0.74, m.hay, 3.2, loftY + 0.40, -3.6, { rotY: 0.05 });
    addCrate(g, m, 1.6, loftY + 0.09, -3.5, { size: 0.72, rotY: 0.2, colliders });
    addLantern(g, m, lighting, loftX, loftY + 1.55, loftZ, { intensity: 8, distance: 10, alwaysOn: true });

    addLadder(g, m, ladders, {
      x: 0.35, y: fy, z: loftZ + loftD / 2 + 0.12, height: loftY + 0.12 - fy, width: 0.72, rotY: 0
    });
    villageGroup.add(g);
  }

  // =========================================================================
  // 4b. FRONTIER BARBER & SHAVING SHOP (Enterable, beside Marshal Office!)
  // =========================================================================
  {
    const bx = wx(-20.8 * xf);
    const bz = wz(14.2 * zs);
    const by = getTerrainHeight(bx, bz);
    const b = createEnterableBuilding({
      width: 6.8,
      depth: 6.6,
      wallHeight: 3.4,
      porchDepth: 1.5,
      wallMat: cfg.storeWall,
      trimMat: cfg.storeTrim,
      roofMat: cfg.roofMat,
      porchMat: cfg.porchMat,
      roofStyle: cfg.roofStyle,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: bx,
      y: by,
      z: bz,
      rotY: Math.PI,
      falseFront: cfg.falseFront,
      falseFrontHeight: Math.max(1.0, cfg.falseFrontH - 0.3),
      signTitle: 'FRONTIER BARBER',
      signSubtitle: 'SHAVES · HAIRCUTS',
      signColors: cfg.signColors || { bg: '#221916', border: '#d9a45b', text: '#faf0dc' },
      windows: { back: [0], left: [0], right: [0] },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;
    addBarberStation(g, m, 0.0, fy, -1.1, { rotY: 0, colliders });
    addBox(g, 2.2, 0.025, 1.6, m.rugRed, 0.0, fy + 0.06, 1.1, { cast: false });
    addPotbellyStove(g, m, lighting, 2.3, fy, -1.9, { colliders });
    addLantern(g, m, lighting, 0.0, fy + b.wallHeight - 0.5, 0.1, { intensity: 10, distance: 11, alwaysOn: true });
    addBarberPole(villageGroup, m, bx + 2.8 * xf, getTerrainHeight(bx + 2.8 * xf, bz - 4.7), bz - 4.7, { colliders });
    registerBarberShopInteractable(interactables, g, {
      id: `barber_${settlementId}`,
      title: `${name} Barber Shop`,
      settlementId,
      settlementName: name,
      localX: 0.0,
      localY: fy,
      localZ: -0.3,
      standLocalX: 0.0,
      standLocalY: fy,
      standLocalZ: 1.2,
      localFaceYaw: 0,
      radius: 2.9
    });
    villageGroup.add(g);
  }

  // =========================================================================
  // 5. REGIONAL SIGNATURE LANDMARKS & VILLAGE PROPS (Unique per Settlement!)
  // =========================================================================
  if (cfg.archetype === 'coastal_village') {
    // Saltmarsh Landing: Timber Harbor Fog-Bell Tower + Fishing Net Racks & Skiff Boats!
    const bt = new THREE.Group();
    bt.position.set(wx(20.0), wy(20.0, -13.0), wz(-13.0));
    addBox(bt, 3.6, 5.2, 3.6, m.woodWhite, 0, 2.6, 0);
    for (const [px, pz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
      addBox(bt, 0.24, 3.2, 0.24, m.woodBlueClapboard, px, 6.8, pz);
    }
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.95, 10), m.brass);
    bell.position.y = 6.9;
    bt.add(bell);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.2, 4), m.slateRoof);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 9.4;
    roof.castShadow = true;
    bt.add(roof);
    addLantern(bt, m, lighting, 0, 6.4, 0, { intensity: 12, distance: 20, alwaysOn: true });
    villageGroup.add(bt);
    addWorldCollider(colliders, bt, 0, 3.0, 0, 3.8, 6.0, 3.8);
    // Fishing net drying frames & overturned skiff boats on the village green
    for (const [nx, nz] of [[19.0, 8.0], [-21.5, -6.5]]) {
      const ny = wy(nx, nz);
      addBox(villageGroup, 0.16, 2.4, 0.16, m.woodDark, wx(nx - 2.0), ny + 1.2, wz(nz));
      addBox(villageGroup, 0.16, 2.4, 0.16, m.woodDark, wx(nx + 2.0), ny + 1.2, wz(nz));
      addBox(villageGroup, 4.2, 0.14, 0.14, m.woodDark, wx(nx), ny + 2.3, wz(nz));
      addBox(villageGroup, 3.7, 1.6, 0.08, m.clothCream, wx(nx), ny + 1.45, wz(nz));
      addMaritimeGear(villageGroup, m, wx(nx + 2.8), ny, wz(nz + 1.5), 0.4, { colliders });
    }
  } else if (cfg.archetype === 'estuary_town') {
    // Kingsford: Octagonal Whitewashed Town Green Gazebo Bandstand!
    const gz = new THREE.Group();
    gz.position.set(wx(20.5), wy(20.5, -12.0), wz(-12.0));
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.5, 8), m.limestone);
    deck.position.y = 0.25;
    deck.castShadow = deck.receiveShadow = true;
    gz.add(deck);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(gz, 0.16, 2.9, 0.16, m.woodWhite, Math.cos(a) * 2.9, 1.9, Math.sin(a) * 2.9);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.0, 2.1, 8), m.slateRoof);
    roof.position.y = 4.35;
    roof.castShadow = true;
    gz.add(roof);
    addLantern(gz, m, lighting, 0, 2.9, 0, { intensity: 11, distance: 16, alwaysOn: true });
    villageGroup.add(gz);
    addWorldCollider(colliders, gz, 0, 1.6, 0, 6.4, 3.2, 6.4);
  } else if (cfg.archetype === 'farmstead_mill') {
    // Millfield: Towering Stone & Timber Gristmill with Side Waterwheel & Conical Grain Silo!
    const gm = new THREE.Group();
    gm.position.set(wx(21.5), wy(21.5, -13.5), wz(-13.5));
    addBox(gm, 6.2, 4.2, 5.6, m.stone, 0, 2.1, 0);
    addBox(gm, 5.8, 3.4, 5.2, m.woodRed, 0, 5.9, 0);
    addBox(gm, 6.8, 0.24, 3.6, m.shingles, 0, 8.2, -1.35, { rotX: -0.38 });
    addBox(gm, 6.8, 0.24, 3.6, m.shingles, 0, 8.2, 1.35, { rotX: 0.38 });
    const mgShape = new THREE.Shape();
    mgShape.moveTo(-2.6, 0);
    mgShape.lineTo(2.6, 0);
    mgShape.lineTo(0, 1.08);
    mgShape.closePath();
    const mgGeo = new THREE.ExtrudeGeometry(mgShape, { depth: 0.22, bevelEnabled: false });
    mgGeo.translate(0, 0, -0.11);
    mgGeo.rotateY(Math.PI / 2);
    for (const gx of [-2.8, 2.8]) {
      const mMesh = new THREE.Mesh(mgGeo, m.woodRed);
      mMesh.position.set(gx, 7.56, 0);
      mMesh.castShadow = mMesh.receiveShadow = true;
      gm.add(mMesh);
    }
    // Big wooden paddle waterwheel mounted on the side wall
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.22, 6, 14), m.woodDark);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(3.35, 2.5, 0);
    gm.add(wheel);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      addBox(gm, 0.35, 4.2, 0.2, m.woodWarm, 3.35, 2.5, 0, { rotX: a });
    }
    // Tall cylindrical wooden grain silo beside the mill
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 8.5, 12), m.woodWeathered);
    silo.position.set(-5.2, 4.25, -1.0);
    silo.castShadow = silo.receiveShadow = true;
    gm.add(silo);
    const siloCap = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.1, 12), m.shingles);
    siloCap.position.set(-5.2, 9.5, -1.0);
    gm.add(siloCap);
    villageGroup.add(gm);
    addWorldCollider(colliders, gm, -1.0, 4.0, 0, 12.5, 8.0, 6.4);
  } else if (cfg.archetype === 'timber_town') {
    // Briggs Ferry: Heavy Timber Log Gate Arch straddling the East entrance + Sawpit Yard!
    const arch = new THREE.Group();
    arch.position.set(wx(22.0), wy(22.0, 0), wz(0));
    addBox(arch, 0.55, 6.2, 0.55, m.woodPineLog, 0, 3.1, -4.4);
    addBox(arch, 0.55, 6.2, 0.55, m.woodPineLog, 0, 3.1, 4.4);
    addBox(arch, 0.72, 0.65, 10.2, m.woodPineLog, 0, 6.1, 0);
    addBox(arch, 1.4, 0.22, 10.8, m.slateRoof, 0, 6.65, 0);
    addLantern(arch, m, lighting, 0, 5.2, -3.5, { intensity: 10, distance: 16 });
    addLantern(arch, m, lighting, 0, 5.2, 3.5, { intensity: 10, distance: 16 });
    villageGroup.add(arch);
    addWorldCollider(colliders, arch, 0, 3.0, -4.4, 0.8, 6.0, 0.8);
    addWorldCollider(colliders, arch, 0, 3.0, 4.4, 0.8, 6.0, 0.8);
    addTimberStack(villageGroup, m, wx(20.5), wy(20.5, -13.0), wz(-13.0), 0.2, { colliders });
    addTimberStack(villageGroup, m, wx(22.5), wy(22.5, -16.0), wz(-16.0), -0.1, { colliders });
  } else if (cfg.archetype === 'timber_outpost') {
    // Pine Hollow: Log Palisade Corner Stockade & Guard Watchtower!
    const tw = new THREE.Group();
    tw.position.set(wx(-22.5), wy(-22.5, -14.0), wz(-14.0));
    for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      addBox(tw, 0.34, 8.4, 0.34, m.woodPineLog, ox, 4.2, oz);
    }
    addBox(tw, 4.4, 0.32, 4.4, m.woodWeathered, 0, 5.8, 0);
    addBox(tw, 4.4, 1.2, 0.24, m.woodDark, 0, 6.5, -2.1);
    addBox(tw, 4.4, 1.2, 0.24, m.woodDark, 0, 6.5, 2.1);
    addBox(tw, 0.24, 1.2, 4.4, m.woodDark, -2.1, 6.5, 0);
    addBox(tw, 0.24, 1.2, 4.4, m.woodDark, 2.1, 6.5, 0);
    addBox(tw, 5.0, 0.28, 5.0, m.shingles, 0, 8.5, 0);
    villageGroup.add(tw);
    addWorldCollider(colliders, tw, 0, 4.2, 0, 3.8, 8.4, 3.8);
    // Log stockade palisade corner walls flanking the north-west perimeter
    for (let px = -24; px <= -14; px += 0.9) {
      addBox(villageGroup, 0.34, 3.1, 0.34, m.woodPineLog, wx(px), wy(px, -22) + 1.55, wz(-22));
    }
    for (let pz = -22; pz <= -11; pz += 0.9) {
      addBox(villageGroup, 0.34, 3.1, 0.34, m.woodPineLog, wx(-24.5), wy(-24.5, pz) + 1.55, wz(pz));
    }
  } else if (cfg.archetype === 'plains_cattle_town') {
    // Prairie Crossing: Tall Plains Windmill + Large Cattle Corral Pens + Extra Covered Wagons!
    const wm = new THREE.Group();
    wm.position.set(wx(20.5), wy(20.5, -16.0), wz(-16.0));
    for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
      addBox(wm, 0.22, 10.2, 0.22, m.woodDark, lx * 0.72, 5.1, lz * 0.72, { rotX: lz * -0.07, rotZ: lx * 0.07 });
    }
    addBox(wm, 2.4, 0.2, 2.4, m.woodWeathered, 0, 5.2, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(wm, 0.44, 2.2, 0.06, m.woodWarm, Math.sin(a) * 1.2, 10.3 + Math.cos(a) * 1.2, 0.75, { rotZ: -a });
    }
    addBox(wm, 0.08, 1.15, 2.6, m.woodRed, 0, 10.3, -1.4);
    villageGroup.add(wm);
    addWorldCollider(colliders, wm, 0, 5.0, 0, 2.6, 10.0, 2.6);
    // Large split-rail cattle corral on South-East side
    const cor = new THREE.Group();
    cor.position.set(wx(24.0), wy(24.0, 14.0), wz(14.0));
    for (const ry of [0.55, 1.05, 1.48]) {
      addBox(cor, 14.0, 0.12, 0.1, m.woodWeathered, 0, ry, -6.0);
      addBox(cor, 14.0, 0.12, 0.1, m.woodWeathered, 0, ry, 6.0);
      addBox(cor, 0.1, 0.12, 12.0, m.woodWeathered, -7.0, ry, 0);
      addBox(cor, 0.1, 0.12, 12.0, m.woodWeathered, 7.0, ry, 0);
    }
    villageGroup.add(cor);
    addWorldCollider(colliders, cor, 0, 0.8, 0, 14.2, 1.6, 12.2);
    addCoveredWagon(villageGroup, m, wx(-24.0), wy(-24.0, -7.5), wz(-7.5), Math.PI / 2 - 0.15, { colliders });
  } else if (cfg.archetype === 'badlands_adobe') {
    // Dusty Gulch: Southwestern Adobe Bell-Arch Gateway + Timber Shade Ramada + Desert Cistern!
    const ba = new THREE.Group();
    ba.position.set(wx(20.0), wy(20.0, -14.5), wz(-14.5));
    addBox(ba, 5.8, 4.6, 1.1, m.adobeWarm, 0, 2.3, 0);
    addBox(ba, 1.3, 2.8, 1.1, m.adobeWarm, -1.8, 6.0, 0);
    addBox(ba, 1.3, 2.8, 1.1, m.adobeWarm, 1.8, 6.0, 0);
    addBox(ba, 4.9, 1.0, 1.15, m.adobeOchre, 0, 7.5, 0);
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.85, 8), m.brass);
    bell.position.set(0, 6.3, 0);
    ba.add(bell);
    // Adobe wooden shade ramada attached to front
    for (const rx of [-2.4, 0, 2.4]) {
      addBox(ba, 0.22, 3.1, 0.22, m.woodDark, rx, 1.55, 3.2);
    }
    addBox(ba, 5.4, 0.16, 3.4, m.woodWeathered, 0, 3.15, 1.7);
    villageGroup.add(ba);
    addWorldCollider(colliders, ba, 0, 2.5, 0, 6.0, 5.0, 1.4);
  } else if (cfg.archetype === 'mining_boomtown') {
    // Silverpeak Diggings: Towering 14m Timber Mine Headframe (Gallows Frame) + Gold Sluice + Ore Carts!
    const hf = new THREE.Group();
    hf.position.set(wx(21.5), wy(21.5, -13.0), wz(-13.0));
    // Heavy A-frame timber headframe legs + hoist wheel at peak
    for (const side of [-1, 1]) {
      addBox(hf, 0.42, 13.5, 0.42, m.woodPineLog, side * 1.9, 6.6, -1.2, { rotZ: side * 0.12 });
      addBox(hf, 0.42, 13.5, 0.42, m.woodPineLog, side * 1.9, 6.6, 1.2, { rotZ: side * 0.12 });
      addBox(hf, 0.36, 12.2, 0.36, m.woodDark, side * 3.6, 5.6, 0, { rotZ: side * 0.34 });
    }
    addBox(hf, 3.6, 0.45, 3.4, m.woodDark, 0, 13.0, 0);
    const sheave = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.16, 6, 14), m.iron);
    sheave.position.set(0, 12.1, 0);
    hf.add(sheave);
    // Elevated wooden ore bin & iron chute beneath headframe
    addBox(hf, 4.6, 3.4, 4.2, m.woodWeathered, 0, 4.2, 0);
    addBox(hf, 1.6, 0.28, 3.2, m.corrugatedIron, 0, 2.4, 2.6, { rotX: 0.42 });
    // Dark mine shaft collar
    addBox(hf, 3.2, 0.35, 3.2, m.coal, 0, 0.18, 0);
    villageGroup.add(hf);
    addWorldCollider(colliders, hf, 0, 3.0, 0, 5.2, 6.0, 4.8);
    // Iron ore carts on timber mine rails
    addIndustrialOreCart(villageGroup, m, wx(21.5), wy(21.5, -6.5), wz(-6.5), 0.1, { colliders });
    addIndustrialOreCart(villageGroup, m, wx(18.0), wy(18.0, -5.8), wz(-5.8), -0.35, { colliders });
  } else {
    // Classic Ashford Creek Wooden Water Tower
    const tx = wx(19.5);
    const tz = wz(-15.0);
    const ty = getTerrainHeight(tx, tz);
    const tower = new THREE.Group();
    tower.position.set(tx, ty, tz);

    for (const lx of [-1.45, 1.45]) {
      for (const lz of [-1.45, 1.45]) {
        addBox(tower, 0.28, 6.2, 0.28, m.woodDark, lx, 3.1, lz);
      }
    }
    addBox(tower, 3.3, 0.16, 0.16, m.woodDark, 0, 2.5, 1.45, { rotZ: 0.35 });
    addBox(tower, 3.3, 0.16, 0.16, m.woodDark, 0, 2.5, -1.45, { rotZ: -0.35 });
    addBox(tower, 4.1, 0.26, 4.1, m.woodWeathered, 0, 6.25, 0);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 3.2, 14), m.woodWarm);
    tank.position.y = 7.95;
    tank.castShadow = tank.receiveShadow = true;
    tower.add(tank);
    for (const hy of [6.9, 7.9, 8.9]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.89, 1.89, 0.09, 14), m.iron);
      band.position.y = hy;
      tower.add(band);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.25, 1.5, 14), m.shingles);
    roof.position.y = 10.25;
    roof.castShadow = true;
    tower.add(roof);

    villageGroup.add(tower);
    addWorldCollider(colliders, tower, 0, 3.0, 0, 3.4, 6.0, 3.4);
  }

  // Village Stone Well (skipped in adobe/mining towns which use cisterns/water troughs instead)
  if (cfg.archetype !== 'badlands_adobe' && cfg.archetype !== 'mining_boomtown') {
    const well = new THREE.Group();
    well.position.set(wx(-2.2 * xf), wy(-2.2 * xf, 6.8 * zs), wz(6.8 * zs));
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.92, 10), m.stone);
    ring.position.y = 0.46;
    ring.castShadow = ring.receiveShadow = true;
    well.add(ring);
    addBox(well, 0.14, 2.3, 0.14, m.woodDark, -0.82, 1.45, 0);
    addBox(well, 0.14, 2.3, 0.14, m.woodDark, 0.82, 1.45, 0);
    addBox(well, 2.2, 0.14, 1.5, cfg.roofMat, 0, 2.7, -0.35, { rotX: 0.42 });
    addBox(well, 2.2, 0.14, 1.5, cfg.roofMat, 0, 2.7, 0.35, { rotX: -0.42 });
    villageGroup.add(well);
    addWorldCollider(colliders, well, 0, 1.0, 0, 2.0, 2.0, 2.0);
  }

  // Covered Frontier Wagon & Lived-In Frontier Street Props (clear of Barber Shop porch!)
  addCoveredWagon(villageGroup, m, wx(-27.2 * xf), wy(-27.2 * xf, 6.8 * zs), wz(6.8 * zs), -Math.PI / 2 + 0.18, { colliders });
  addWaterTrough(villageGroup, m, wx(15.2 * xf), wy(15.2 * xf, -5.8 * zs), wz(-5.8 * zs), 0, { colliders });
  addFlourSacks(villageGroup, m, wx(-17.8 * xf), wy(-17.8 * xf, -8.2 * zs), wz(-8.2 * zs), 0.3, { colliders });
  addHandcart(villageGroup, m, wx(-5.2 * xf), wy(-5.2 * xf, -8.5 * zs), wz(-8.5 * zs), 0.55, { colliders });
  addNoticeBoard(villageGroup, m, wx(-4.8 * xf), wy(-4.8 * xf, 7.6 * zs), wz(7.6 * zs), Math.PI - 0.25, { colliders });
  registerWantedBoardInteractable(interactables, wx(-4.8 * xf), wy(-4.8 * xf, 7.6 * zs), wz(7.6 * zs), {
    id: `wanted_board_${settlementId}`,
    title: `${name} Marshal Notice Board`,
    settlementId,
    settlementName: name
  });
  addWoodenBench(villageGroup, m, wx(-0.2 * xf), wy(-0.2 * xf, 8.6 * zs), wz(8.6 * zs), Math.PI, { colliders });
  addHayBaleCluster(villageGroup, m, wx(14.8 * xf), wy(14.8 * xf, 12.2 * zs), wz(12.2 * zs), -0.2, { colliders });
  addWheelbarrow(villageGroup, m, wx(0.6 * xf), wy(0.6 * xf, 11.5 * zs), wz(11.5 * zs), -0.6, { fill: 'coal', colliders });
  addTimberStack(villageGroup, m, wx(15.5 * xf), wy(15.5 * xf, 17.0 * zs), wz(17.0 * zs), Math.PI / 2, { colliders });
  addCargoCluster(villageGroup, m, wx(-17.6 * xf), wy(-17.6 * xf, 8.8 * zs), wz(8.8 * zs), 0.4, { colliders });

  // Western Edge Campfire
  {
    const cx = wx(-25.5);
    const cz = wz(7.8);
    const cy = getTerrainHeight(cx, cz);
    const flame = addCampfire(villageGroup, m, lighting, cx, cy, cz);
    animatedFlames.push(flame);
    colliders.push(new THREE.Box3(
      new THREE.Vector3(cx - 0.8, cy - 0.2, cz - 0.8),
      new THREE.Vector3(cx + 0.8, cy + 0.7, cz + 0.8)
    ));
    addBox(villageGroup, 1.6, 0.36, 0.38, m.woodDark, cx + 1.6, getTerrainHeight(cx + 1.6, cz) + 0.18, cz + 0.6, { rotY: 0.5 });
    addBox(villageGroup, 1.6, 0.36, 0.38, m.woodDark, cx - 1.5, getTerrainHeight(cx - 1.5, cz) + 0.18, cz + 1.0, { rotY: -0.4 });
  }

  // Wooden Creek Bridge on the East entrance (spanning cleanly over the flowing Ashford Creek)
  if (includeBridge && creekCenterXFn) {
    const bx = creekCenterXFn(originZ);
    const bridgeSpan = 14.8;
    const bridge = new THREE.Group();
    bridge.position.set(bx, 0.22, originZ);
    addBox(bridge, bridgeSpan, 0.26, 5.4, m.woodWeathered, 0, 0, 0);
    addWalkableFloor(walkableSurfaces, bridge, 0, 0, bridgeSpan + 0.6, 5.4, 0.13, { isBridge: true });
    // Timber support pilings driven deep into the creek bed
    for (const px of [-5.6, -2.0, 2.0, 5.6]) {
      for (const pz of [-2.2, 2.2]) {
        addBox(bridge, 0.28, 3.4, 0.28, m.woodDark, px, -1.75, pz);
      }
      addBox(bridge, 0.26, 0.26, 5.1, m.woodDark, px, -0.25, 0);
    }
    for (const rz of [-2.55, 2.55]) {
      addBox(bridge, bridgeSpan, 0.12, 0.12, m.woodDark, 0, 1.05, rz);
      addWorldCollider(colliders, bridge, 0, 0.6, rz, bridgeSpan, 1.2, 0.22);
      for (let px = -6.8; px <= 6.81; px += 2.72) {
        addBox(bridge, 0.18, 1.25, 0.18, m.woodDark, px, 0.55, rz);
      }
    }
    addLantern(bridge, m, lighting, -6.8, 1.55, -2.55, { intensity: 9, distance: 15 });
    addLantern(bridge, m, lighting, 6.8, 1.55, 2.55, { intensity: 9, distance: 15 });
    villageGroup.add(bridge);
  }

  // Street Lantern Posts
  const postCoords = [
    [-18.0, -5.8], [-2.5, -5.8], [16.0, -5.8], [-18.0, 5.8], [16.0, 5.8]
  ];
  for (const [lx, lz] of postCoords) {
    const px = wx(lx);
    const pz = wz(lz);
    const py = getTerrainHeight(px, pz);
    const post = new THREE.Group();
    post.position.set(px, py, pz);
    addBox(post, 0.16, 3.4, 0.16, m.woodDark, 0, 1.7, 0);
    addBox(post, 0.72, 0.12, 0.12, m.woodDark, 0.28, 3.25, 0);
    addLantern(post, m, lighting, 0.56, 2.95, 0, { intensity: 10, distance: 16 });
    villageGroup.add(post);
    addWorldCollider(colliders, post, 0, 1.7, 0, 0.28, 3.4, 0.28);
  }

  // Compact Frontier Caravan Trail Turnout on western village edge
  addCaravanStagingYard(villageGroup, m, lighting, {
    x: wx(-34),
    y: getTerrainHeight(wx(-34), wz(-13)),
    z: wz(-13),
    rotY: 0,
    tier: 'frontier_settlement',
    townName: name,
    colliders
  });
  addHitchingPost(villageGroup, m, wx(-38), getTerrainHeight(wx(-38), wz(-14)), wz(-14), 0, { colliders, interactables, title: `${name} Caravan Hitching Post` });
  const vYardFire = addCampfire(villageGroup, m, lighting, wx(-31), getTerrainHeight(wx(-31), wz(-15)), wz(-15));
  if (animatedFlames) animatedFlames.push(vYardFire);

  // Split-Rail Fences
  const fenceRuns = [
    { x1: -28, z1: -15, x2: -18, z2: -15 },
    { x1: 16, z1: -10, x2: 26, z2: -10 },
    { x1: 16, z1: 10, x2: 26, z2: 10 },
    { x1: -27, z1: 14, x2: -17, z2: 14 }
  ];
  for (const run of fenceRuns) {
    const x1 = wx(run.x1);
    const z1 = wz(run.z1);
    const x2 = wx(run.x2);
    const z2 = wz(run.z2);
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(z2 - z1, x2 - x1);
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    const my = getTerrainHeight(mx, mz);
    const fg = new THREE.Group();
    fg.position.set(mx, my, mz);
    fg.rotation.y = -angle;
    addBox(fg, len, 0.1, 0.1, m.woodWeathered, 0, 0.95, 0);
    addBox(fg, len, 0.1, 0.1, m.woodWeathered, 0, 0.48, 0);
    const posts = Math.max(2, Math.floor(len / 2.8));
    for (let i = 0; i <= posts; i++) {
      const px = -len / 2 + (i / posts) * len;
      addBox(fg, 0.14, 1.25, 0.14, m.woodDark, px, 0.62, 0);
    }
    villageGroup.add(fg);
    addWorldCollider(colliders, fg, 0, 0.65, 0, len, 1.3, 0.24);
  }

  scene.add(villageGroup);

  return {
    name,
    group: villageGroup,
    colliders,
    walkableSurfaces,
    ladders,
    animatedFlames,
    update(elapsed) {
      for (const flame of animatedFlames) {
        const s = 1 + Math.sin(elapsed * 14) * 0.12 + Math.cos(elapsed * 21) * 0.08;
        flame.scale.set(1, s, 1);
      }
    }
  };
}

// Backwards-compatible export alias
export function buildEasternVillage(scene, lighting, colliders = [], options = {}) {
  return buildWesternSettlement(scene, lighting, colliders, options);
}
