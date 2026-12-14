import * as THREE from 'three';
import { getTerrainHeight } from '../terrain.js';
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
  addCaravanStagingYard,
  addChurchSteeple,
  addCobblestoneRoad,
  addGasLampPost,
  addRailWaterTower,
  addStoneSidewalk,
  createFacadeBuilding
} from './easternArchitecture.js';
import {
  addCargoCluster,
  addClothesline,
  addCoalBin,
  addFlatbedDray,
  addFlourSacks,
  addHandcart,
  addHayBaleCluster,
  addLuggagePile,
  addMailPostBox,
  addMarketStall,
  addNoticeBoard,
  addPlanterBox,
  addStreetSignPost,
  addStreetWaterPump,
  addTimberStack,
  addWaterTrough,
  addWheelbarrow,
  addWoodenBench
} from './streetProps.js';

/**
 * Reusable Medium County-Seat & Railhead Town builder (e.g. "Hollowbrook").
 * Distinct intermediate Eastern tier:
 * - Cobblestone Main Street + cross lane transitioning to western dirt trails
 * - Inland Railhead Depot, freight siding, water tower, and rail line terminus
 * - 5 enterable hero buildings (Depot, Mercantile, 2-story Saloon/Hotel, Courthouse/Jail, Livery)
 * - 9 brick & clapboard filler buildings + white-steeple chapel
 */
export function buildRailheadTown(scene, lighting, colliders = [], {
  originX = -40,
  originZ = 0,
  name = 'Hollowbrook',
  settlementId = 'hollowbrook',
  mats = null,
  walkableSurfaces = [],
  ladders = [],
  animatedFlames = [],
  smokePuffs = [],
  interactables = []
} = {}) {
  const m = mats || createVillageMaterialLibrary(lighting);
  const townGroup = new THREE.Group();
  const wx = (lx) => originX + lx;
  const wz = (lz) => originZ + lz;
  const wy = (lx, lz) => getTerrainHeight(originX + lx, originZ + lz);
  const baseY = wy(0, 0);

  // Per-town architectural identity so every Railhead Town has its own silhouette, palette, layout & landmarks!
  const themeMap = {
    hollowbrook: {
      style: 'county_seat',
      xFlip: 1,
      cobble: true,
      depotX: 0,
      depotWall: m.woodWarm, depotTrim: m.woodDark, depotRoof: m.slateRoof,
      depotTitle: 'HOLLOWBROOK RAILHEAD', depotSub: 'FRONTIER TERMINUS · FREIGHT · MAIL',
      mercWall: m.brickRed, mercTrim: m.limestone, mercRoof: m.slateRoof, mercRoofStyle: 'flat_parapet',
      mercTitle: 'COUNTY MERCANTILE', mercSub: 'DRY GOODS · SADDLERY · PROVISIONS',
      hotelWall: m.brickBrown, hotelTrim: m.woodDark, hotelRoof: m.slateRoof, hotelRoofStyle: 'pitched',
      hotelTitle: "THE RAILMAN'S REST", hotelSub: 'HOTEL · SALOON · HOT MEALS',
      courtWall: m.limestone, courtTrim: m.stone, courtRoof: m.slateRoof, courtRoofStyle: 'flat_parapet',
      courtTitle: 'COUNTY COURTHOUSE', courtSub: 'MARSHAL OFFICE · COUNTY JAIL',
      liveryWall: m.woodRed, liveryRoof: m.shingles,
      liveryTitle: 'HOLLOWBROOK LIVERY', liverySub: 'BLACKSMITH · HORSES · WAGONS',
      chapelWall: m.woodClapboard, chapelTrim: m.woodDark, chapelX: -16,
      bankTitle: 'COUNTY BANK & LAND', pressTitle: 'HOLLOWBROOK GAZETTE',
      millTitle: 'GRAIN & FEED MILL', shedTitle: 'RAIL FREIGHT SHED', docTitle: 'DOCTOR & SURGEON'
    },
    clearwater_station: {
      style: 'lakeside',
      xFlip: -1, // Mirrors Main St layout (Mercantile East, Hotel West, Courthouse East, Livery West!)
      cobble: true,
      depotX: -10,
      depotWall: m.woodBlueClapboard, depotTrim: m.woodWhite, depotRoof: m.slateRoof,
      depotTitle: 'CLEARWATER STATION', depotSub: 'LAKESIDE RAIL · STEAMER CONNECT',
      mercWall: m.woodWhite, mercTrim: m.woodBlueClapboard, mercRoof: m.slateRoof, mercRoofStyle: 'pitched',
      mercTitle: 'LAKESIDE MERCANTILE', mercSub: 'OUTFITTERS · TACKLE · PROVISIONS',
      hotelWall: m.woodSageClapboard, hotelTrim: m.woodWhite, hotelRoof: m.slateRoof, hotelRoofStyle: 'pitched',
      hotelTitle: 'THE BLUE HERON HOTEL', hotelSub: 'LAKESIDE INN · DINING · SPIRITS',
      courtWall: m.woodWhite, courtTrim: m.stone, courtRoof: m.slateRoof, courtRoofStyle: 'flat_parapet',
      courtTitle: 'CLEARWATER MARSHAL', courtSub: 'LAKE COUNTY LAW · JAIL',
      liveryWall: m.woodBlueClapboard, liveryRoof: m.slateRoof,
      liveryTitle: 'CLEARWATER BOAT & LIVERY', liverySub: 'HORSES · SKIFFS · SMITHY',
      chapelWall: m.woodWhite, chapelTrim: m.woodBlueClapboard, chapelX: 16,
      bankTitle: 'LAKEVIEW SAVINGS BANK', pressTitle: 'CLEARWATER CHRONICLE',
      millTitle: 'ICE & BOAT HOUSE', shedTitle: 'LAKESIDE FREIGHT DOCK', docTitle: 'LAKESIDE APOTHECARY'
    },
    creekbend: {
      style: 'timber_mill',
      xFlip: 1,
      cobble: false, // Frontier timber boardwalks & packed dirt logging street!
      depotX: 8,
      depotWall: m.woodPineLog, depotTrim: m.woodDark, depotRoof: m.corrugatedIron,
      depotTitle: 'CREEKBEND STATION', depotSub: 'TIMBER FREIGHT · LUMBER RAIL',
      mercWall: m.woodPineLog, mercTrim: m.woodDark, mercRoof: m.shingles, mercRoofStyle: 'pitched',
      mercTitle: "TIMBERMEN'S SUPPLY", mercSub: 'SAWS · AXES · CAMP PROVISIONS',
      hotelWall: m.woodRed, hotelTrim: m.woodDark, hotelRoof: m.shingles, hotelRoofStyle: 'pitched',
      hotelTitle: "THE SAWYER'S ARMS", hotelSub: 'LOGGING HOTEL · SALOON',
      courtWall: m.stone, courtTrim: m.woodDark, courtRoof: m.shingles, courtRoofStyle: 'pitched',
      courtTitle: 'CREEKBEND MARSHAL', courtSub: 'TIMBERLANDS LAW · HOLDING JAIL',
      liveryWall: m.woodPineLog, liveryRoof: m.corrugatedIron,
      liveryTitle: 'SAWMILL & LOGGING LIVERY', liverySub: 'DRAFT TEAMS · IRONWORK · WAGONS',
      chapelWall: m.woodWarm, chapelTrim: m.woodDark, chapelX: 20,
      bankTitle: 'TIMBER & LAND OFFICE', pressTitle: 'CREEKBEND DISPATCH',
      millTitle: 'STEAM PLANING MILL', shedTitle: 'LUMBER LOADING SHED', docTitle: 'CAMP SURGEON'
    },
    redwater_junction: {
      style: 'plains_cattle',
      xFlip: -1,
      cobble: false, // Wide dusty Great Plains cowtown railhead!
      depotX: -6,
      depotWall: m.woodWeathered, depotTrim: m.woodDark, depotRoof: m.shingles,
      depotTitle: 'REDWATER JUNCTION', depotSub: 'PLAINS RAIL TERMINUS · CATTLE LINE',
      mercWall: m.adobeOchre, mercTrim: m.woodDark, mercRoof: m.shingles, mercRoofStyle: 'flat_parapet',
      mercTitle: 'PLAINS OUTFITTERS', mercSub: 'SADDLERY · AMMO · TRAIL GEAR',
      hotelWall: m.brickBrown, hotelTrim: m.woodWarm, hotelRoof: m.shingles, hotelRoofStyle: 'flat_parapet',
      hotelTitle: 'THE LONGHORN SALOON', hotelSub: 'PLAINS HOTEL · CARDS · WHISKEY',
      courtWall: m.sandstone, courtTrim: m.woodDark, courtRoof: m.shingles, courtRoofStyle: 'flat_parapet',
      courtTitle: 'TERRITORIAL MARSHAL', courtSub: 'FEDERAL BOUNTIES · JAIL',
      liveryWall: m.woodWeathered, liveryRoof: m.shingles,
      liveryTitle: 'STOCKYARD LIVERY', liverySub: 'MUSTANGS · SHOEING · STAGECOACH',
      chapelWall: m.adobeOchre, chapelTrim: m.woodDark, chapelX: -18,
      bankTitle: "CATTLEMEN'S BANK", pressTitle: 'REDWATER GAZETTE',
      millTitle: 'HAY & GRAIN BARN', shedTitle: 'CATTLE CAR LOADING SHED', docTitle: 'PLAINS DOCTOR'
    }
  };
  const cfg = themeMap[settlementId] || themeMap.hollowbrook;
  const xf = cfg.xFlip;

  // =========================================================================
  // 1. MAIN STREET, CROSS STREET & SIDEWALKS (Cobblestone East vs Timber/Dirt Frontier)
  // =========================================================================
  if (cfg.cobble) {
    addCobblestoneRoad(townGroup, m, walkableSurfaces, {
      x: wx(0), y: baseY, z: wz(0), width: 10.0, length: 98, rotY: Math.PI / 2, hasCurbs: true
    });
    addCobblestoneRoad(townGroup, m, walkableSurfaces, {
      x: wx(0), y: baseY - 0.012, z: wz(-6), width: 8.0, length: 68, rotY: 0, hasCurbs: false
    });
    addCobblestoneRoad(townGroup, m, walkableSurfaces, {
      x: wx(0), y: baseY, z: wz(-35), width: 8.0, length: 82, rotY: Math.PI / 2, hasCurbs: false
    });
    for (const [bx, blen] of [[-28, 42], [28, 42]]) {
      addStoneSidewalk(townGroup, m, walkableSurfaces, {
        x: wx(bx), y: baseY, z: wz(-6.6), width: 2.8, length: blen, rotY: Math.PI / 2
      });
      addStoneSidewalk(townGroup, m, walkableSurfaces, {
        x: wx(bx), y: baseY, z: wz(6.6), width: 2.8, length: blen, rotY: Math.PI / 2
      });
    }
  } else {
    // Raised timber boardwalk sidewalks along dusty frontier railhead Main Street!
    for (const [bx, blen] of [[-28, 44], [28, 44]]) {
      addBox(townGroup, blen, 0.16, 2.6, m.woodWeathered, wx(bx), baseY + 0.08, wz(-6.7));
      addBox(townGroup, blen, 0.16, 2.6, m.woodWeathered, wx(bx), baseY + 0.08, wz(6.7));
      addWalkableFloor(walkableSurfaces, townGroup, wx(bx), wz(-6.7), blen, 2.6, baseY + 0.16);
      addWalkableFloor(walkableSurfaces, townGroup, wx(bx), wz(6.7), blen, 2.6, baseY + 0.16);
    }
  }

  // =========================================================================
  // 2. HERO ENTERABLE BUILDINGS (5 Full Interiors)
  // =========================================================================

  // --- HERO 1: RAILHEAD DEPOT & FREIGHT OFFICE (Tracks at lz = -56) ---
  {
    const lx = cfg.depotX;
    const lz = -46.5;
    const b = createEnterableBuilding({
      width: 13.6,
      depth: 8.4,
      wallHeight: 3.8,
      porchDepth: 1.8,
      wallMat: cfg.depotWall,
      trimMat: cfg.depotTrim,
      roofMat: cfg.depotRoof,
      foundationMat: m.stone,
      porchMat: m.woodWeathered,
      roofStyle: 'pitched',
      falseFront: false,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: 0,
      signTitle: cfg.depotTitle,
      signSubtitle: cfg.depotSub,
      signColors: { bg: '#26201a', border: '#d8ab5c', text: '#f6ead4' },
      backDoor: true,
      windows: {
        back: [-3.8, 3.8],
        left: [0],
        right: [0]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    addCounter(g, m, 2.2, fy, -0.8, { length: 4.4, depth: 0.82, hasScale: true, colliders });
    addStockedShelf(g, m, 2.4, fy, -3.5, { width: 4.4, style: 'books', colliders });
    addPotbellyStove(g, m, lighting, -4.8, fy, -2.4, { colliders });
    addBox(g, 3.2, 0.5, 0.58, m.woodDark, -3.4, fy + 0.25, 1.6);
    addWorldCollider(colliders, g, -3.4, fy + 0.35, 1.6, 3.2, 0.7, 0.65);
    addCrate(g, m, -5.2, fy, 2.2, { size: 0.78, rotY: 0.18, colliders });
    addBarrel(g, m, -4.2, fy, 2.5, { colliders });

    // Timber Railhead Platform along tracks (-Z)
    const platZ = -6.0;
    addBox(g, 24.0, 0.32, 3.4, m.woodWeathered, 0, 0.16, platZ);
    addWalkableFloor(walkableSurfaces, g, 0, platZ, 24.0, 3.4, 0.32);
    addBox(g, 22.0, 0.16, 3.8, m.shingles, 0, 3.9, platZ - 0.15, { rotX: -0.12 });
    for (let px = -9.5; px <= 9.5; px += 4.75) {
      addBox(g, 0.18, 3.7, 0.18, m.woodDark, px, 2.0, platZ - 1.2);
    }
    addLantern(g, m, lighting, -6.0, 3.4, platZ, { intensity: 10, distance: 15 });
    addLantern(g, m, lighting, 6.0, 3.4, platZ, { intensity: 10, distance: 15 });
    townGroup.add(g);
  }

  // Railhead Water Tower
  addRailWaterTower(townGroup, m, colliders, wx(26 * xf), wy(26 * xf, -62), wz(-62));

  // --- HERO 2: COUNTY MERCANTILE & OUTFITTERS ---
  {
    const lx = -21 * xf;
    const lz = -14.2;
    const b = createEnterableBuilding({
      width: 11.4,
      depth: 9.6,
      wallHeight: 3.8,
      porchDepth: 2.0,
      wallMat: cfg.mercWall,
      trimMat: cfg.mercTrim,
      roofMat: cfg.mercRoof,
      foundationMat: m.stone,
      porchMat: cfg.cobble ? m.sidewalk : m.woodWeathered,
      roofStyle: cfg.mercRoofStyle,
      falseFront: true,
      falseFrontHeight: 1.4,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: 0,
      signTitle: cfg.mercTitle,
      signSubtitle: cfg.mercSub,
      signColors: { bg: '#2c1e15', border: '#d6a95d', text: '#f8ebd1' },
      windows: { back: [-2.6, 2.6], left: [-3.0, 1.8], right: [-3.0, 1.8] },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    addInteriorWall(g, m, colliders, {
      x: 0, y: fy, z: -1.4, length: 11.0, height: b.wallHeight, axis: 'x',
      hasDoor: true, doorOffset: -2.6, doorWidth: 1.35, wallMat: m.woodClapboard
    });
    addCounter(g, m, 2.0, fy, 0.2, { length: 4.8, depth: 0.84, hasScale: true, colliders });
    addStockedShelf(g, m, 2.0, fy, -0.95, { width: 4.8, style: 'store', colliders });
    addStockedShelf(g, m, -5.0, fy, 1.8, { width: 4.0, rotY: Math.PI / 2, style: 'store', colliders });
    addPotbellyStove(g, m, lighting, -3.8, fy, 3.6, { colliders });
    addBarrel(g, m, -3.8, fy, 0.2, { colliders });
    addBox(g, 3.0, 0.025, 2.0, m.rugRed, 0.4, fy + 0.07, 2.2, { cast: false });
    addOutfitterWardrobe(g, m, 3.9, fy, 2.75, { rotY: -0.82, colliders });
    registerOutfitterShopInteractable(interactables, g, {
      id: `outfitter_${settlementId}`,
      title: cfg.mercTitle || `${name} Mercantile`,
      settlementName: name,
      localX: 3.1,
      localY: fy,
      localZ: 2.5,
      standLocalX: 0.4,
      standLocalY: fy,
      standLocalZ: 2.2,
      localFaceYaw: 0,
      radius: 2.6
    });
    registerProvisionsShopInteractable(interactables, g, {
      id: `provisions_${settlementId}`,
      title: `${cfg.mercTitle || name} Counter & Assayer`,
      settlementName: name,
      localX: 1.5,
      localY: fy,
      localZ: 1.15,
      radius: 2.7
    });
    // Back stockroom & desk
    addTableAndChairs(g, m, 1.2, fy, -3.2, { chairs: 1, round: false, width: 1.6, depth: 0.84, colliders });
    addCrate(g, m, -3.6, fy, -3.4, { size: 0.78, colliders });
    addCrate(g, m, -2.6, fy, -3.2, { size: 0.68, rotY: 0.2, colliders });
    addLantern(g, m, lighting, 0, fy + b.wallHeight - 0.55, -3.0, { intensity: 10, distance: 12, alwaysOn: true });
    townGroup.add(g);
  }

  // --- HERO 3: 2-STORY HOTEL & SALOON ---
  {
    const lx = 21 * xf;
    const lz = -14.6;
    const stairX = 5.2;
    const stairZ = 0.2;
    const b = createEnterableBuilding({
      width: 13.2,
      depth: 10.2,
      wallHeight: 3.8,
      secondStory: true,
      secondStoryHeight: 3.3,
      porchDepth: 2.2,
      wallMat: cfg.hotelWall,
      trimMat: cfg.hotelTrim,
      roofMat: cfg.hotelRoof,
      foundationMat: m.stone,
      porchMat: m.woodWeathered,
      roofStyle: cfg.hotelRoofStyle,
      falseFront: true,
      falseFrontHeight: 1.5,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: 0,
      signTitle: cfg.hotelTitle,
      signSubtitle: cfg.hotelSub,
      keepLitAtNight: true,
      stairCutout: { x: stairX, z: stairZ, w: 1.85, d: 4.6 },
      windows: {
        back: [-3.4, 2.0],
        left: [-2.2, 2.0],
        right: [-2.2, 2.0],
        upperBack: [-3.8, 0.2, 3.8],
        upperLeft: [-2.2, 2.0],
        upperRight: [-2.2, 2.0]
      },
      openFrontDoors: 'saloon'
    });
    const g = b.group;
    const fy = b.floorY;
    const uy = b.upperY;

    addCounter(g, m, -1.2, fy, -2.4, { length: 5.8, depth: 0.86, isBar: true, colliders });
    addStockedShelf(g, m, -1.2, fy, -4.4, { width: 5.6, style: 'bar', colliders });
    addPiano(g, m, -5.4, fy, 1.6, { rotY: Math.PI / 2, colliders });
    addTableAndChairs(g, m, -1.2, fy, 1.6, { chairs: 3, round: true, colliders });
    addTableAndChairs(g, m, 2.2, fy, 1.6, { chairs: 3, round: true, colliders });
    addPotbellyStove(g, m, lighting, -5.4, fy, -2.6, { colliders });

    addStaircase(g, m, colliders, walkableSurfaces, {
      x: stairX, y: fy, z: stairZ, width: 1.55, runLength: 4.6, riseHeight: b.wallHeight + 0.11,
      leftRail: true, rightRail: false
    });
    // Safety railings beside and at front edge of stairwell on 2nd floor
    addBox(g, 0.1, 1.0, 4.7, m.woodDark, stairX - 0.92, uy + 0.5, stairZ, { cast: false });
    addWorldCollider(colliders, g, stairX - 0.92, uy + 0.6, stairZ, 0.18, 1.15, 4.7);
    addBox(g, 2.1, 1.0, 0.1, m.woodDark, stairX + 0.08, uy + 0.5, stairZ + 2.35, { cast: false });
    addWorldCollider(colliders, g, stairX + 0.08, uy + 0.6, stairZ + 2.35, 2.1, 1.15, 0.18);

    // Fully enclosed Room 1 & Room 2 with framed doorways and flush corner joins
    addInteriorWall(g, m, colliders, {
      x: -4.1, y: uy, z: -0.6, length: 4.75, height: b.secondStoryHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.0, doorWidth: 1.28, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: -1.8, y: uy, z: -2.75, length: 4.5, height: b.secondStoryHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: 0.4, y: uy, z: -0.6, length: 4.58, height: b.secondStoryHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.0, doorWidth: 1.28, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: 2.6, y: uy, z: -2.75, length: 4.5, height: b.secondStoryHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addBed(g, m, -4.4, uy, -3.2, { blanketMat: m.clothRed, colliders });
    addDresser(g, m, -5.6, uy, -1.8, { rotY: Math.PI / 2, hasWashbasin: true, colliders });
    addBed(g, m, 0.4, uy, -3.2, { blanketMat: m.clothGreen, colliders });
    addNightstand(g, m, 1.6, uy, -3.9, { colliders });
    addLantern(g, m, lighting, -0.6, uy + b.secondStoryHeight - 0.52, 2.0, { intensity: 10, distance: 14, alwaysOn: true });
    townGroup.add(g);
  }

  // --- HERO 4: COUNTY COURTHOUSE & MARSHAL OFFICE ---
  {
    const lx = -21 * xf;
    const lz = 14.2;
    const b = createEnterableBuilding({
      width: 12.2,
      depth: 9.8,
      wallHeight: 4.0,
      porchDepth: 2.0,
      wallMat: cfg.courtWall,
      trimMat: cfg.courtTrim,
      roofMat: cfg.courtRoof,
      foundationMat: m.stone,
      porchMat: cfg.cobble ? m.limestone : m.woodWeathered,
      roofStyle: cfg.courtRoofStyle,
      falseFront: true,
      falseFrontHeight: 1.55,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: Math.PI, // Facing North onto Main St
      signTitle: cfg.courtTitle,
      signSubtitle: cfg.courtSub,
      signColors: { bg: '#1d242b', border: '#d8b263', text: '#f6ead4' },
      windows: { back: [-3.2, 3.2], left: [-3.15, 1.8], right: [-3.15, 1.8] },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    // Rooftop civic bell cupola silhouette
    addBox(g, 2.6, 2.2, 2.6, m.woodClapboard, 0, fy + b.wallHeight + 2.2, 1.6);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.1, 8), m.copperVerdi);
    dome.position.set(0, fy + b.wallHeight + 4.3, 1.6);
    dome.castShadow = true;
    g.add(dome);

    addTableAndChairs(g, m, -2.4, fy, 1.8, { chairs: 2, round: false, width: 1.85, depth: 0.9, colliders });
    addStockedShelf(g, m, -5.4, fy, 1.8, { width: 3.0, rotY: Math.PI / 2, style: 'books', colliders });
    addPotbellyStove(g, m, lighting, 4.4, fy, 2.4, { colliders });

    // Enclosed Marshal's Chambers / Quarters (Back-Left: x ∈ [-5.82, -0.38], z ∈ [-4.62, -1.70]) — seals left side of Cell 1!
    addInteriorWall(g, m, colliders, {
      x: -0.38, y: fy, z: -3.18, length: 3.12, height: b.wallHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: -3.12, y: fy, z: -1.70, length: 5.64, height: b.wallHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.65, doorWidth: 1.3, wallMat: m.woodClapboard
    });
    addBed(g, m, -4.7, fy, -3.4, { rotY: 0, blanketMat: m.clothRed, colliders });
    addDresser(g, m, -2.3, fy, -4.15, { hasWashbasin: true, colliders });
    addLantern(g, m, lighting, -3.1, fy + b.wallHeight - 0.55, -3.15, { intensity: 9, distance: 10, alwaysOn: true });

    // Two flush-enclosed Jail Cells (Back-Right: x ∈ [-0.38, +5.82], sealed against partition, back, and right walls!)
    addJailCell(g, m, 1.17, fy, -3.16, { width: 3.1, depth: 2.92, height: b.wallHeight, rightBars: true, colliders });
    addJailCell(g, m, 4.27, fy, -3.16, { width: 3.1, depth: 2.92, height: b.wallHeight, colliders });
    addLantern(g, m, lighting, 2.6, fy + b.wallHeight - 0.55, -0.8, { intensity: 10, distance: 13, alwaysOn: true });
    addBox(g, 3.2, 0.025, 2.0, m.rugBlue, 0, fy + 0.07, 1.8, { cast: false });
    townGroup.add(g);
  }

  // --- HERO 5: LIVERY & SMITHY ---
  {
    const lx = 21 * xf;
    const lz = 14.4;
    const b = createEnterableBuilding({
      width: 13.4,
      depth: 10.4,
      wallHeight: 5.2,
      porchDepth: 0,
      hasWoodFloor: false,
      hasCeilingBeams: true,
      doorWidth: 3.5,
      doorHeight: 3.3,
      wallMat: cfg.liveryWall,
      trimMat: m.woodDark,
      roofMat: cfg.liveryRoof,
      roofStyle: 'pitched',
      falseFront: false,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: Math.PI, // Facing North onto Main St
      signTitle: cfg.liveryTitle,
      signSubtitle: cfg.liverySub,
      windows: { back: [-3.5, 3.5], left: [-2.0, 2.0], right: [-2.0, 2.0] },
      openFrontDoors: 'barn'
    });
    const g = b.group;
    addBox(g, 2.1, 1.1, 1.6, m.stone, -4.4, 0.55, -3.2);
    addWorldCollider(colliders, g, -4.4, 0.55, -3.2, 2.2, 1.2, 1.7);
    addBox(g, 1.15, 0.72, 0.52, m.iron, -3.0, 0.36, -1.4);
    addWorldCollider(colliders, g, -3.0, 0.4, -1.4, 1.2, 0.8, 0.6);
    for (let s = 0; s < 3; s++) {
      const sz = -2.8 + s * 2.7;
      addBox(g, 3.5, 1.35, 0.14, m.woodDark, 4.7, 0.68, sz - 1.3);
      addWorldCollider(colliders, g, 4.7, 0.7, sz - 1.3, 3.5, 1.4, 0.22);
      addBox(g, 1.1, 0.42, 1.0, m.hay, 5.5, 0.21, sz);
    }
    const loftY = 2.8;
    addBox(g, 13.0, 0.2, 3.8, m.woodWeathered, 0, loftY, -3.1);
    addWalkableFloor(walkableSurfaces, g, 0, -3.1, 13.0, 3.8, loftY + 0.1);
    addLadder(g, m, ladders, { x: -1.6, y: 0, z: -1.1, height: loftY + 0.1, rotY: 0 });
    townGroup.add(g);
  }

  // --- HERO 6: ENTERABLE BARBER & SHAVING PARLOR ---
  {
    const lx = -37.5 * xf;
    const lz = 13.6;
    const b = createEnterableBuilding({
      width: 9.0,
      depth: 8.4,
      wallHeight: 3.6,
      porchDepth: 1.6,
      wallMat: cfg.style === 'lakeside' ? m.woodWhite : cfg.style === 'plains_cattle' ? m.adobeOchre : m.woodClapboard,
      trimMat: m.woodDark,
      roofMat: cfg.depotRoof,
      porchMat: m.woodWeathered,
      roofStyle: 'pitched',
      falseFront: true,
      falseFrontHeight: 1.2,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: Math.PI,
      signTitle: `${name.toUpperCase()} BARBER`,
      signSubtitle: 'SHAVES · HAIRCUTS · TONICS',
      signColors: { bg: '#221916', border: '#d9a45b', text: '#faf0dc' },
      windows: { back: [0], left: [0], right: [0] },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;
    addBarberStation(g, m, 0.2, fy, -1.5, { rotY: 0, colliders });
    addBarberStation(g, m, -2.5, fy, -1.5, { rotY: 0, colliders });
    addBox(g, 2.8, 0.025, 2.0, m.rugRed, 0.2, fy + 0.06, 1.3, { cast: false });
    addPotbellyStove(g, m, lighting, 3.2, fy, -2.6, { colliders });
    addLantern(g, m, lighting, 0.0, fy + b.wallHeight - 0.55, 0.2, { intensity: 11, distance: 12, alwaysOn: true });
    addBarberPole(townGroup, m, wx(lx + 3.8 * xf), wy(lx + 3.8 * xf, lz - 5.6) + 0.16, wz(lz - 5.6), { colliders });
    registerBarberShopInteractable(interactables, g, {
      id: `barber_${settlementId}`,
      title: `${name} Barber & Shaving Parlor`,
      settlementId,
      settlementName: name,
      localX: 0.2,
      localY: fy,
      localZ: -0.6,
      standLocalX: 0.2,
      standLocalY: fy,
      standLocalZ: 1.4,
      localFaceYaw: 0,
      radius: 3.1
    });
    townGroup.add(g);
  }

  // =========================================================================
  // 3. TOWN FILLER BUILDINGS & REGIONAL LANDMARKS (Unique per Railhead Town!)
  // =========================================================================
  const fillers = [
    // Flanking Main St (North side)
    { lx: -37.5 * xf, lz: -13.6, rotY: 0, w: 11.2, d: 9.0, stories: 2, wall: cfg.style === 'lakeside' ? m.woodWhite : cfg.style === 'timber_mill' ? m.woodPineLog : cfg.style === 'plains_cattle' ? m.sandstone : m.limestone, trim: cfg.courtTrim, roof: cfg.style === 'timber_mill' ? 'pitched' : 'flat_parapet', awning: m.clothNavy, title: cfg.bankTitle, seed: 31 },
    { lx: 38.0 * xf, lz: -13.6, rotY: 0, w: 10.8, d: 9.0, stories: cfg.style === 'plains_cattle' ? 1 : 2, wall: cfg.style === 'lakeside' ? m.woodBlueClapboard : cfg.style === 'timber_mill' ? m.woodWarm : cfg.style === 'plains_cattle' ? m.woodWeathered : m.brickRed, trim: cfg.mercTrim, roof: cfg.style === 'lakeside' ? 'mansard' : 'flat_parapet', awning: m.clothGreen, title: cfg.pressTitle, sub: 'PRINT & TELEGRAPH', seed: 32 },
    // Facing Station Lane (-35)
    { lx: -28.0 * xf, lz: -25.4, rotY: Math.PI, w: 13.5, d: 8.2, stories: 2, wall: cfg.style === 'lakeside' ? m.woodSageClapboard : cfg.style === 'timber_mill' ? m.woodRed : m.brickBrown, trim: m.stone, roof: 'pitched', hasShop: false, title: cfg.millTitle, seed: 33 },
    ...(cfg.style !== 'plains_cattle'
      ? [{ lx: 28.0 * xf, lz: -25.4, rotY: Math.PI, w: 13.5, d: 8.2, stories: 2, wall: cfg.style === 'timber_mill' ? m.woodPineLog : m.woodWarm, trim: m.woodDark, roof: 'pitched', hasShop: false, title: cfg.shedTitle, seed: 34 }]
      : []),
    // Flanking Main St (South side — Barber Parlor occupies -37.5*xf)
    { lx: 38.0 * xf, lz: 13.6, rotY: Math.PI, w: 10.4, d: 8.8, stories: 2, wall: cfg.style === 'lakeside' ? m.woodSageClapboard : cfg.style === 'timber_mill' ? m.woodPineLog : m.woodSageClapboard, trim: m.woodClapboard, roof: 'pitched', awning: m.clothCream, title: cfg.docTitle, seed: 36 },
    // Southern lane
    ...(cfg.style !== 'timber_mill'
      ? [{ lx: 22.0 * xf, lz: 31.0, rotY: Math.PI, w: 12.2, d: 8.6, stories: 2, wall: cfg.style === 'lakeside' ? m.woodBlueClapboard : cfg.style === 'plains_cattle' ? m.woodWeathered : m.brickRed, trim: m.limestone, roof: 'pitched', hasShop: false, seed: 37 }]
      : []),
    { lx: -38.0 * xf, lz: 30.5, rotY: Math.PI, w: 10.4, d: 8.4, stories: 2, wall: cfg.style === 'plains_cattle' ? m.adobeWarm : m.woodBlueClapboard, trim: m.woodClapboard, roof: 'pitched', hasShop: false, seed: 38 }
  ];

  for (const f of fillers) {
    createFacadeBuilding(townGroup, m, colliders, {
      x: wx(f.lx),
      y: wy(f.lx, f.lz),
      z: wz(f.lz),
      rotY: f.rotY,
      width: f.w,
      depth: f.d,
      stories: f.stories,
      wallMat: f.wall,
      trimMat: f.trim,
      roofStyle: f.roof,
      hasShopfront: f.hasShop !== false,
      awningMat: f.awning || null,
      signTitle: f.title || '',
      signSubtitle: f.sub || '',
      seed: f.seed
    });
  }

  // Regional Signature Landmarks!
  if (cfg.style === 'timber_mill') {
    // Creekbend Station: Open-Air Steam Sawmill & Log Derrick Yard on South-West!
    const sm = new THREE.Group();
    sm.position.set(wx(-18), wy(-18, 31), wz(31));
    addBox(sm, 16.0, 0.36, 10.0, m.woodWeathered, 0, 0.18, 0);
    for (const px of [-7.4, -2.5, 2.5, 7.4]) {
      for (const pz of [-4.4, 4.4]) {
        addBox(sm, 0.35, 4.6, 0.35, m.woodDark, px, 2.5, pz);
      }
    }
    addBox(sm, 17.2, 0.22, 6.2, m.corrugatedIron, 0, 5.2, -2.6, { rotX: -0.26 });
    addBox(sm, 17.2, 0.22, 6.2, m.corrugatedIron, 0, 5.2, 2.6, { rotX: 0.26 });
    // Saw carriage + big steel circular sawblade + stacked pine log on rollers
    addBox(sm, 11.0, 0.9, 1.8, m.woodDark, 0, 0.8, 0);
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.08, 16), m.railSteel);
    blade.rotation.x = Math.PI / 2;
    blade.position.set(0.5, 1.65, 0.45);
    sm.add(blade);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 7.6, 8), m.woodPineLog);
    log.rotation.z = Math.PI / 2;
    log.position.set(-1.5, 1.55, 0);
    sm.add(log);
    // Brick boiler chimney beside sawmill
    addBox(sm, 1.6, 11.5, 1.6, m.brickSoot, 8.8, 5.75, -2.0);
    townGroup.add(sm);
    addWorldCollider(colliders, sm, 0, 2.5, 0, 16.5, 5.0, 10.2);
  } else {
    // Eastern / Lakeside / Plains Chapel with Spire!
    addChurchSteeple(townGroup, m, colliders, {
      x: wx(cfg.chapelX), y: wy(cfg.chapelX, 33), z: wz(33), rotY: Math.PI, wallMat: cfg.chapelWall, trimMat: cfg.chapelTrim
    });
  }

  if (cfg.style === 'plains_cattle') {
    // Redwater Junction: Large Timber Cattle Stockyard Pens & Rail Loading Chute along North-West siding!
    const sy = new THREE.Group();
    sy.position.set(wx(-28), wy(-28, -28), wz(-28));
    const pw = 18.0;
    const pd = 12.0;
    for (let x = -pw / 2; x <= pw / 2; x += 3.0) {
      addBox(sy, 0.2, 1.65, 0.2, m.woodDark, x, 0.82, -pd / 2);
      addBox(sy, 0.2, 1.65, 0.2, m.woodDark, x, 0.82, pd / 2);
    }
    for (let z = -pd / 2; z <= pd / 2; z += 3.0) {
      addBox(sy, 0.2, 1.65, 0.2, m.woodDark, -pw / 2, 0.82, z);
      addBox(sy, 0.2, 1.65, 0.2, m.woodDark, pw / 2, 0.82, z);
      addBox(sy, 0.2, 1.65, 0.2, m.woodDark, 0, 0.82, z); // Center pen divider
    }
    for (const ry of [0.55, 1.0, 1.42]) {
      addBox(sy, pw, 0.12, 0.1, m.woodWeathered, 0, ry, -pd / 2);
      addBox(sy, pw, 0.12, 0.1, m.woodWeathered, 0, ry, pd / 2);
      addBox(sy, 0.1, 0.12, pd, m.woodWeathered, -pw / 2, ry, 0);
      addBox(sy, 0.1, 0.12, pd, m.woodWeathered, pw / 2, ry, 0);
      addBox(sy, 0.1, 0.12, pd, m.woodWeathered, 0, ry, 0);
    }
    // Sloped cattle rail-car loading chute extending toward the northern tracks
    addBox(sy, 2.2, 0.22, 6.2, m.woodWeathered, 4.5, 0.85, -pd / 2 - 2.8, { rotX: 0.24 });
    addBox(sy, 0.16, 1.5, 6.2, m.woodDark, 3.4, 1.55, -pd / 2 - 2.8, { rotX: 0.24 });
    addBox(sy, 0.16, 1.5, 6.2, m.woodDark, 5.6, 1.55, -pd / 2 - 2.8, { rotX: 0.24 });
    townGroup.add(sy);
    addWorldCollider(colliders, sy, 0, 0.85, 0, pw + 0.4, 1.7, pd + 0.4);
  }

  // =========================================================================
  // 4. TOWN SQUARE CENTERPIECE (Stone Well / Lakeside Gazebo / Plains Windmill)
  // =========================================================================
  if (cfg.style === 'lakeside') {
    // Clearwater Station: Octagonal Timber Lakeside Gazebo Bandstand in the square!
    const gz = new THREE.Group();
    gz.position.set(wx(8.5), wy(8.5, 10.5), wz(10.5));
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.45, 8), m.woodWhite);
    deck.position.y = 0.225;
    deck.castShadow = deck.receiveShadow = true;
    gz.add(deck);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(gz, 0.14, 2.9, 0.14, m.woodWhite, Math.cos(a) * 2.8, 1.85, Math.sin(a) * 2.8);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.8, 1.9, 8), m.slateRoof);
    roof.position.y = 4.2;
    roof.castShadow = true;
    gz.add(roof);
    addLantern(gz, m, lighting, 0, 2.9, 0, { intensity: 10, distance: 15, alwaysOn: true });
    townGroup.add(gz);
    addWorldCollider(colliders, gz, 0, 1.5, 0, 6.2, 3.2, 6.2);
  } else if (cfg.style === 'plains_cattle') {
    // Redwater Junction: Tall Wooden Plains Windmill Water Pump!
    const wm = new THREE.Group();
    wm.position.set(wx(8.5), wy(8.5, 9.8), wz(9.8));
    for (const [lx, lz] of [[-1.0, -1.0], [1.0, -1.0], [-1.0, 1.0], [1.0, 1.0]]) {
      addBox(wm, 0.22, 9.5, 0.22, m.woodDark, lx * 0.72, 4.75, lz * 0.72, { rotX: lz * -0.07, rotZ: lx * 0.07 });
    }
    addBox(wm, 2.2, 0.18, 2.2, m.woodWeathered, 0, 4.8, 0);
    // Windmill rotor hub, 8 radial wooden blades & tail vane
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.6, 8), m.iron);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 9.6, 0.6);
    wm.add(hub);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(wm, 0.42, 2.1, 0.06, m.woodWarm, Math.sin(a) * 1.15, 9.6 + Math.cos(a) * 1.15, 0.72, { rotZ: -a });
    }
    addBox(wm, 0.08, 1.1, 2.4, m.woodRed, 0, 9.6, -1.4);
    // Water trough beneath windmill
    addWaterTrough(wm, m, 0, 0, 1.8, 0, { colliders });
    townGroup.add(wm);
    addWorldCollider(colliders, wm, 0, 4.5, 0, 2.4, 9.0, 2.4);
  } else {
    // Hollowbrook & Creekbend: Town Square Stone Well
    const well = new THREE.Group();
    well.position.set(wx(-8.5), wy(-8.5, 9.2), wz(9.2));
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.92, 10), m.stone);
    ring.position.y = 0.46;
    ring.castShadow = ring.receiveShadow = true;
    well.add(ring);
    addBox(well, 0.14, 2.3, 0.14, m.woodDark, -0.82, 1.45, 0);
    addBox(well, 0.14, 2.3, 0.14, m.woodDark, 0.82, 1.45, 0);
    addBox(well, 2.2, 0.14, 1.5, m.slateRoof, 0, 2.7, -0.35, { rotX: 0.42 });
    addBox(well, 2.2, 0.14, 1.5, m.slateRoof, 0, 2.7, 0.35, { rotX: -0.42 });
    townGroup.add(well);
    addWorldCollider(colliders, well, 0, 1.0, 0, 2.0, 2.0, 2.0);
  }

  // Medium Railhead Caravan Staging Post on western edge (open to Main St for living NPC caravans)
  addCaravanStagingYard(townGroup, m, lighting, {
    x: wx(-54),
    y: wy(-54, 16),
    z: wz(16),
    rotY: Math.PI,
    tier: 'railhead_town',
    townName: name,
    colliders
  });
  const rYardFire = addCampfire(townGroup, m, lighting, wx(-60), wy(-60, 18.5), wz(18.5));
  if (animatedFlames) animatedFlames.push(rYardFire);
  addHitchingPost(townGroup, m, wx(-48.5), wy(-48.5, 10.5), wz(10.5), 0, { colliders, interactables, title: `${name} Caravan Hitching Post` });
  addHitchingPost(townGroup, m, wx(-16), wy(-16, -7.8), wz(-7.8), 0, { colliders, interactables, title: `${name} West Hitching Post` });
  addHitchingPost(townGroup, m, wx(14), wy(14, -7.8), wz(-7.8), 0, { colliders, interactables, title: `${name} East Hitching Post` });

  // --- Town Square, Main Street & Civic Props ---
  addNoticeBoard(townGroup, m, wx(-11.8), baseY, wz(9.4), 0.35, { colliders });
  registerWantedBoardInteractable(interactables, wx(-11.8), baseY, wz(9.4), {
    id: `wanted_board_${settlementId}`,
    title: `${name} Marshal Notice Board`,
    settlementId,
    settlementName: name
  });
  addWoodenBench(townGroup, m, wx(-5.8), baseY, wz(10.8), -Math.PI / 2, { colliders });
  addWoodenBench(townGroup, m, wx(-8.5), baseY, wz(12.6), Math.PI, { colliders });
  addStreetWaterPump(townGroup, m, wx(6.4), baseY + 0.16, wz(-6.8), 0, { colliders });
  addMailPostBox(townGroup, m, wx(-6.2), baseY + 0.16, wz(-6.8), { colliders });
  addStreetSignPost(townGroup, m, wx(-5.4), baseY + 0.16, wz(-5.8), 0, { colliders });
  // Planters flanking County Courthouse & County Bank
  addPlanterBox(townGroup, m, wx(-26.8), baseY + 0.16, wz(7.1), { colliders });
  addPlanterBox(townGroup, m, wx(-15.2), baseY + 0.16, wz(7.1), { colliders });
  addPlanterBox(townGroup, m, wx(-42.5), baseY + 0.16, wz(-7.1), { colliders });
  addPlanterBox(townGroup, m, wx(-32.5), baseY + 0.16, wz(-7.1), { colliders });
  // Market stall outside County Mercantile & Horse Watering Troughs
  addMarketStall(townGroup, m, wx(-29.2), baseY + 0.16, wz(-7.2), 0, { canopyMat: m.clothNavy, colliders });
  addWaterTrough(townGroup, m, wx(29.2), baseY + 0.16, wz(-7.2), 0, { colliders });
  addWaterTrough(townGroup, m, wx(13.2), baseY + 0.16, wz(7.2), Math.PI, { colliders });
  addWoodenBench(townGroup, m, wx(35.8), baseY + 0.16, wz(-7.1), 0, { colliders });
  addWoodenBench(townGroup, m, wx(34.5), baseY + 0.16, wz(7.1), Math.PI, { colliders });
  addFlourSacks(townGroup, m, wx(-14.2), baseY + 0.16, wz(-7.6), 0.3, { colliders });
  addBarrel(townGroup, m, wx(44.2), baseY + 0.16, wz(-7.4), { colliders });
  addCrate(townGroup, m, wx(45.1), baseY + 0.16, wz(-7.6), { size: 0.7, rotY: 0.22, colliders });

  // --- Railhead Depot Platform, Grain Mill & Freight Yard ---
  const dx = cfg.depotX;
  addLuggagePile(townGroup, m, wx(dx - 8.2), baseY + 0.32, wz(-52.2), 0.2, { colliders });
  addLuggagePile(townGroup, m, wx(dx + 7.8), baseY + 0.32, wz(-52.2), -0.3, { colliders });
  addWoodenBench(townGroup, m, wx(dx - 4.8), baseY + 0.32, wz(-51.6), Math.PI, { colliders });
  addWoodenBench(townGroup, m, wx(dx + 4.8), baseY + 0.32, wz(-51.6), Math.PI, { colliders });
  addHandcart(townGroup, m, wx(dx - 10.5), baseY, wz(-42.2), 0.45, { colliders });
  addFlatbedDray(townGroup, m, wx(dx + 18.5), baseY, wz(-41.5), Math.PI / 2 - 0.12, { cargo: 'crates', colliders });
  addCargoCluster(townGroup, m, wx(34.5 * xf), baseY, wz(-31.2), -0.2, { colliders });
  addFlourSacks(townGroup, m, wx(-24.5 * xf), baseY, wz(-30.5), 0.25, { colliders });
  addHayBaleCluster(townGroup, m, wx(-35.5 * xf), baseY, wz(-30.8), 0.15, { colliders });
  addTimberStack(townGroup, m, wx(dx + 14.5), baseY, wz(-45.5), 0, { colliders });

  // --- Livery Yard & Southern Townhomes ---
  addHayBaleCluster(townGroup, m, wx(30.2 * xf), baseY, wz(12.2), -0.3, { colliders });
  addWheelbarrow(townGroup, m, wx(29.8 * xf), baseY, wz(16.8), 0.9, { fill: 'hay', colliders });
  addTimberStack(townGroup, m, wx(31.2 * xf), baseY, wz(21.2), Math.PI / 2, { colliders });
  addClothesline(townGroup, m, wx(-37.2 * xf), baseY, wz(21.8), 0, { span: 6.4, colliders });
  addCoalBin(townGroup, m, wx(-44.5 * xf), baseY, wz(14.2), Math.PI / 2, { colliders });
  addWoodenBench(townGroup, m, wx(-10.2 * xf), baseY, wz(25.2), Math.PI, { colliders });

  const lampCoords = [
    [-40, -5.8], [-12, -5.8], [12, -5.8], [40, -5.8],
    [-40, 5.8], [-12, 5.8], [12, 5.8], [40, 5.8],
    [-16, -31], [16, -31]
  ];
  for (const [lx, lz] of lampCoords) {
    addGasLampPost(townGroup, m, lighting, colliders, wx(lx), wy(lx, lz) + 0.12, wz(lz), {
      intensity: 10,
      distance: 18
    });
  }

  scene.add(townGroup);

  return {
    name,
    group: townGroup,
    walkableSurfaces,
    ladders,
    animatedFlames,
    smokePuffs
  };
}
