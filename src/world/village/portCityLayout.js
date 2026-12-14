import * as THREE from 'three';
import { getCoastlineX, getTerrainHeight } from '../terrain.js';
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
  addCaravanStagingYard,
  addChurchSteeple,
  addCobblestoneRoad,
  addDockCrane,
  addDockedSteamship,
  addGasLampPost,
  addHarborPier,
  addHarborSeawallAndBarriers,
  addIndustrialFoundry,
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
  addIndustrialOreCart,
  addIronPipeBundle,
  addLuggagePile,
  addMailPostBox,
  addMaritimeGear,
  addMarketStall,
  addNewsstandRack,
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
 * Reusable Large Dense Industrial Port City builder (e.g. "Port Merrick" — Starting Eastern City).
 * Features:
 * - Multi-block cobblestone road grid & stone sidewalks
 * - Atlantic harbor stone seawall, 3 walkable timber piers, dock cranes, moored steam-packet ship,
 *   and invisible ocean safety barriers so players cannot jump into the sea
 * - Union Rail Depot + train shed + parked 1880s steam locomotive & railcars
 * - Merrick Ironworks Industrial Foundry with twin smoking chimneys
 * - 6 enterable hero buildings + ~20 multi-story brick/limestone filler buildings
 */
export function buildIndustrialPortCity(scene, lighting, colliders = [], {
  originX = 215,
  originZ = 0,
  coastX = 315,
  name = 'Port Merrick',
  settlementId = 'port_merrick',
  mats = null,
  walkableSurfaces = [],
  ladders = [],
  animatedFlames = [],
  smokePuffs = [],
  interactables = []
} = {}) {
  const m = mats || createVillageMaterialLibrary(lighting);
  const cityGroup = new THREE.Group();
  const isNorthernPort = settlementId === 'cape_halcyon';
  const wx = (lx) => originX + lx;
  const wz = (lz) => originZ + lz;
  const wy = (lx, lz) => getTerrainHeight(originX + lx, originZ + lz);
  const cityUpper = name.toUpperCase();

  // =========================================================================
  // 1. COBBLESTONE STREET GRID & STONE SIDEWALKS
  // =========================================================================
  // Main Cobblestone Avenue (E-W along z = 0, connects smoothly west to Eastern River bridge & Frontier Highway)
  addCobblestoneRoad(cityGroup, m, walkableSurfaces, {
    x: wx(0), y: 0, z: wz(0), width: 11.0, length: 174, rotY: Math.PI / 2, hasCurbs: true
  });
  // North Rail Avenue (E-W along z = -36, terminates cleanly at Westgate Cross Street without dead-end stub)
  addCobblestoneRoad(cityGroup, m, walkableSurfaces, {
    x: wx(13.5), y: 0, z: wz(-36), width: 9.0, length: 147, rotY: Math.PI / 2, hasCurbs: true
  });
  // South Mill Street (E-W along z = +38, terminates cleanly at Westgate Cross Street without dead-end stub)
  addCobblestoneRoad(cityGroup, m, walkableSurfaces, {
    x: wx(13.5), y: 0, z: wz(38), width: 9.0, length: 147, rotY: Math.PI / 2, hasCurbs: true
  });

  // North-South Cross Streets: Westgate (-58), Market (-4), Foundry (+48)
  // Offset -0.012m below E-W avenues to completely eliminate intersection Z-fighting!
  for (const cx of [-58, -4, 48]) {
    addCobblestoneRoad(cityGroup, m, walkableSurfaces, {
      x: wx(cx), y: -0.012, z: wz(1), width: 8.4, length: 82, rotY: 0, hasCurbs: false
    });
  }

  // Grand Harbor Promenade & Stone Quay along Atlantic Seawall (lx = +92, spans z = -78..+78)
  addStoneSidewalk(cityGroup, m, walkableSurfaces, {
    x: wx(92.5), y: 0, z: wz(0), width: 14.5, length: 158, height: 0.18
  });

  // Raised stone sidewalks framing Main Avenue blocks
  const blockSpans = [
    [-31, 40], // West block
    [22, 38],  // Center block
    [68, 28]   // East harbor block
  ];
  for (const [bx, blen] of blockSpans) {
    addStoneSidewalk(cityGroup, m, walkableSurfaces, {
      x: wx(bx), y: 0, z: wz(-7.2), width: 3.1, length: blen, rotY: Math.PI / 2
    });
    addStoneSidewalk(cityGroup, m, walkableSurfaces, {
      x: wx(bx), y: 0, z: wz(7.2), width: 3.1, length: blen, rotY: Math.PI / 2
    });
  }

  // =========================================================================
  // 2. HERO ENTERABLE BUILDINGS (6 Full Interiors)
  // =========================================================================

  // --- HERO 1: UNION RAIL DEPOT & TELEGRAPH (North side of Rail Ave, tracks behind at lz = -56) ---
  {
    const lx = isNorthernPort ? 16 : -18;
    const lz = -46.5;
    const b = createEnterableBuilding({
      width: 16.0,
      depth: 8.6,
      wallHeight: 4.1,
      porchDepth: 2.0,
      wallMat: isNorthernPort ? m.woodBlueClapboard : m.brickRed,
      trimMat: isNorthernPort ? m.woodWhite : m.limestone,
      roofMat: m.slateRoof,
      foundationMat: m.limestone,
      porchMat: m.sidewalk,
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
      signTitle: isNorthernPort ? `${cityUpper} TERMINUS` : 'PORT MERRICK UNION DEPOT',
      signSubtitle: isNorthernPort ? 'NORTHERN COASTAL RAIL · FREIGHT' : 'EASTERN PACIFIC RAIL · TELEGRAPH',
      signColors: isNorthernPort
        ? { bg: '#182a38', border: '#e3c785', text: '#f6f2e8' }
        : { bg: '#1b242c', border: '#d9b166', text: '#f6ead4' },
      backDoor: true,
      windows: {
        back: [-4.6, 4.6],
        left: [0],
        right: [0]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    // Partition between Waiting Hall (west) and Ticket/Telegraph Office (east)
    // Note: axis:'z' rotates +PI/2 so local +X -> -Z; doorOffset:+2.0 places doorway at z=-2.0 (clear of ticket counter)
    addInteriorWall(g, m, colliders, {
      x: 2.4, y: fy, z: 0, length: 8.2, height: b.wallHeight, axis: 'z',
      hasDoor: true, doorOffset: 2.0, doorWidth: 1.35, wallMat: m.woodClapboard
    });
    // Ticket counter & waiting room benches
    addCounter(g, m, 2.0, fy, 1.4, { length: 3.6, depth: 0.78, rotY: -Math.PI / 2, hasScale: false, colliders });
    addBox(g, 3.8, 0.52, 0.62, m.woodDark, -3.2, fy + 0.26, -1.8);
    addBox(g, 3.8, 0.52, 0.62, m.woodDark, -3.2, fy + 0.26, 1.4);
    addWorldCollider(colliders, g, -3.2, fy + 0.35, -1.8, 3.8, 0.7, 0.65);
    addWorldCollider(colliders, g, -3.2, fy + 0.35, 1.4, 3.8, 0.7, 0.65);
    addPotbellyStove(g, m, lighting, -6.4, fy, -2.6, { colliders });
    addCrate(g, m, -6.2, fy, 2.4, { size: 0.75, rotY: 0.2, colliders });
    addCrate(g, m, -5.2, fy, 2.6, { size: 0.62, rotY: -0.15, colliders });
    addTableAndChairs(g, m, 5.2, fy, -1.6, { chairs: 1, round: false, width: 1.8, depth: 0.85, colliders });
    addStockedShelf(g, m, 7.2, fy, 1.0, { width: 3.0, rotY: -Math.PI / 2, style: 'books', colliders });
    addLantern(g, m, lighting, -4.0, fy + b.wallHeight - 0.55, 0, { intensity: 12, distance: 15, alwaysOn: true });

    // Covered Cast-Iron Train Platform behind depot (-Z side, facing tracks at lz = -56)
    const platZ = -6.2;
    addBox(g, 28.0, 0.32, 3.6, m.sidewalk, 0, 0.16, platZ, { cast: false });
    addWalkableFloor(walkableSurfaces, g, 0, platZ, 28.0, 3.6, 0.32);
    // Corrugated iron platform canopy on cast-iron pillars
    addBox(g, 26.5, 0.18, 4.2, m.corrugatedIron, 0, 4.15, platZ - 0.2, { rotX: -0.1 });
    for (let px = -11.5; px <= 11.5; px += 5.75) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.9, 8), m.iron);
      col.position.set(px, 2.15, platZ - 1.3);
      col.castShadow = true;
      g.add(col);
    }
    addLantern(g, m, lighting, -7.5, 3.7, platZ, { intensity: 11, distance: 16 });
    addLantern(g, m, lighting, 7.5, 3.7, platZ, { intensity: 11, distance: 16 });
    cityGroup.add(g);
  }

  // Union Depot Water Tower (train models removed for now)
  addRailWaterTower(cityGroup, m, colliders, wx(-46), wy(-46, -62.5), wz(-62.5));

  // --- HERO 2: GRAND EASTERN OUTFITTERS / HALCYON MARITIME CHANDLERY ---
  {
    const lx = isNorthernPort ? 22 : -31;
    const lz = isNorthernPort ? 14.8 : -14.8;
    const b = createEnterableBuilding({
      width: 13.4,
      depth: 10.0,
      wallHeight: 3.9,
      secondStory: true,
      secondStoryHeight: 3.4,
      porchDepth: 1.8,
      wallMat: isNorthernPort ? m.woodWhite : m.brickRed,
      trimMat: isNorthernPort ? m.woodBlueClapboard : m.limestone,
      roofMat: m.slateRoof,
      foundationMat: m.limestone,
      porchMat: isNorthernPort ? m.woodWeathered : m.sidewalk,
      roofStyle: isNorthernPort ? 'pitched' : 'flat_parapet',
      falseFront: !isNorthernPort,
      falseFrontHeight: 1.35,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: isNorthernPort ? Math.PI : 0,
      signTitle: isNorthernPort ? 'HALCYON CHANDLERY' : 'GRAND EASTERN OUTFITTERS',
      signSubtitle: isNorthernPort ? 'CLOTHING · SEA PROVISIONS · FURS' : 'CLOTHING · TAILORING · FRONTIER GEAR',
      signColors: isNorthernPort
        ? { bg: '#162834', border: '#d8bc74', text: '#f7f1e3' }
        : { bg: '#2b1d14', border: '#d8ab5c', text: '#f9ecd2' },
      stairCutout: { x: -5.0, z: -1.0, w: 1.9, d: 4.6 },
      windows: {
        back: [-3.2, 2.8],
        left: [-2.2, 2.2],
        right: [-2.2, 2.2],
        upperBack: [-3.2, 2.8],
        upperLeft: [-2.2, 2.2],
        upperRight: [-2.2, 2.2]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;
    const uy = b.upperY;

    // Ground Floor Emporium Counters & Stocked Shelves
    addCounter(g, m, 2.0, fy, -0.5, { length: 5.8, depth: 0.86, hasScale: true, colliders });
    addStockedShelf(g, m, 2.0, fy, -4.3, { width: 6.2, style: 'store', colliders });
    addStockedShelf(g, m, 6.1, fy, 1.2, { width: 4.8, rotY: -Math.PI / 2, style: 'store', colliders });
    addBarrel(g, m, -2.8, fy, 2.2, { colliders });
    addBarrel(g, m, -2.0, fy, 2.5, { colliders });
    addCrate(g, m, -2.6, fy, -2.4, { size: 0.82, rotY: 0.12, colliders });
    addPotbellyStove(g, m, lighting, -2.5, fy, 0.2, { colliders });
    addBox(g, 3.6, 0.025, 2.4, m.rugRed, 1.2, fy + 0.07, 2.2, { cast: false });
    addOutfitterWardrobe(g, m, 4.45, fy, 3.15, { rotY: -0.78, colliders });
    registerOutfitterShopInteractable(interactables, g, {
      id: `outfitter_${settlementId}`,
      title: isNorthernPort ? 'Halcyon Chandlery & Outfitters' : 'Grand Eastern Outfitters',
      settlementName: name,
      localX: 3.4,
      localY: fy,
      localZ: 2.8,
      standLocalX: 1.15,
      standLocalY: fy,
      standLocalZ: 2.15,
      localFaceYaw: 0,
      radius: 2.7
    });
    registerProvisionsShopInteractable(interactables, g, {
      id: `provisions_${settlementId}`,
      title: isNorthernPort ? 'Halcyon Provisions & Assayer' : 'Grand Eastern Mercantile & Assayer',
      settlementName: name,
      localX: 1.5,
      localY: fy,
      localZ: 0.55,
      radius: 2.9
    });

    // Walkable Staircase to 2nd-floor Outfitters Office & Stockroom + stairwell safety railings
    addStaircase(g, m, colliders, walkableSurfaces, {
      x: -5.0, y: fy, z: -1.0, width: 1.6, runLength: 4.6, riseHeight: b.wallHeight + 0.11,
      leftRail: false, rightRail: true
    });
    addBox(g, 0.1, 1.0, 4.8, m.woodDark, -4.0, uy + 0.5, -1.0, { cast: false });
    addWorldCollider(colliders, g, -4.0, uy + 0.6, -1.0, 0.18, 1.15, 4.8);
    addBox(g, 2.55, 1.0, 0.1, m.woodDark, -5.25, uy + 0.5, 1.35, { cast: false });
    addWorldCollider(colliders, g, -5.25, uy + 0.6, 1.35, 2.55, 1.15, 0.18);
    addTableAndChairs(g, m, 2.2, uy, -1.8, { chairs: 2, round: false, width: 2.0, depth: 0.95, colliders });
    addStockedShelf(g, m, 5.8, uy, -0.5, { width: 4.4, rotY: -Math.PI / 2, style: 'books', colliders });
    addCrate(g, m, -1.0, uy, -3.2, { size: 0.85, colliders });
    addCrate(g, m, 0.1, uy, -3.1, { size: 0.72, rotY: 0.25, colliders });
    addLantern(g, m, lighting, 1.5, uy + b.secondStoryHeight - 0.55, 0, { intensity: 11, distance: 14, alwaysOn: true });
    cityGroup.add(g);
  }

  // --- HERO 3: FIRST ATLANTIC BANK / NORTHERN MARITIME EXCHANGE ---
  {
    const lx = isNorthernPort ? -31 : 14;
    const lz = -14.8;
    const b = createEnterableBuilding({
      width: 11.8,
      depth: 10.0,
      wallHeight: 4.5,
      porchDepth: 2.0,
      wallMat: isNorthernPort ? m.stone : m.limestone,
      trimMat: isNorthernPort ? m.limestone : m.stone,
      roofMat: m.slateRoof,
      foundationMat: m.stone,
      porchMat: m.limestone,
      roofStyle: 'flat_parapet',
      falseFront: true,
      falseFrontHeight: 1.6,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: 0,
      signTitle: isNorthernPort ? 'NORTHERN MARITIME BANK' : 'FIRST ATLANTIC BANK',
      signSubtitle: isNorthernPort ? 'TRADE BILLS · BULLION · VAULT' : 'DEPOSITS · GOLD ASSAY · EXCHANGE',
      signColors: isNorthernPort
        ? { bg: '#1b2630', border: '#d4b86a', text: '#f5efe0' }
        : { bg: '#1e2824', border: '#d9b560', text: '#f6edd8' },
      windows: {
        back: [-2.6, 2.6],
        left: [-1.8, 1.8],
        right: [-1.8, 1.8]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    // Classical Bank Teller Counter with Brass Bars
    addCounter(g, m, 0, fy, -0.6, { length: 8.6, depth: 0.88, hasScale: true, colliders });
    for (let bx = -3.8; bx <= 3.8; bx += 0.38) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.35, 6), m.brass);
      bar.position.set(bx, fy + 1.72, -0.35);
      g.add(bar);
    }
    addBox(g, 8.8, 0.1, 0.14, m.woodDark, 0, fy + 2.4, -0.35);

    // Heavy Iron Bank Vault Door centered on Back Wall (-Z)
    addBox(g, 2.6, 2.75, 0.35, m.iron, 0, fy + 1.4, -4.52);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 6, 12), m.brass);
    wheel.position.set(0.35, fy + 1.42, -4.32);
    g.add(wheel);
    addStockedShelf(g, m, -4.8, fy, -3.2, { width: 2.6, rotY: Math.PI / 2, style: 'books', colliders });
    addTableAndChairs(g, m, 3.4, fy, -3.1, { chairs: 1, round: false, width: 1.6, depth: 0.85, colliders });
    addBox(g, 3.8, 0.025, 2.4, m.rugBlue, 0, fy + 0.07, 2.2, { cast: false });
    cityGroup.add(g);
  }

  // --- HERO 4: THE IRON ANCHOR / THE ALBATROSS GRAND HOTEL ---
  {
    const lx = isNorthernPort ? 22 : 31.5;
    const lz = -15.0;
    const stairX = 5.4;
    const stairZ = 0.2;
    const b = createEnterableBuilding({
      width: 13.6,
      depth: 10.6,
      wallHeight: 3.8,
      secondStory: true,
      secondStoryHeight: 3.3,
      porchDepth: 2.2,
      wallMat: isNorthernPort ? m.woodSageClapboard : m.brickBrown,
      trimMat: isNorthernPort ? m.woodWhite : m.woodDark,
      roofMat: m.slateRoof,
      foundationMat: m.stone,
      porchMat: isNorthernPort ? m.woodWeathered : m.sidewalk,
      roofStyle: isNorthernPort ? 'pitched' : 'flat_parapet',
      falseFront: !isNorthernPort,
      falseFrontHeight: 1.3,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: 0,
      signTitle: isNorthernPort ? 'THE ALBATROSS INN' : 'THE IRON ANCHOR',
      signSubtitle: isNorthernPort ? 'HARBOR HOTEL · ALEHOUSE · DINING' : 'GRAND HOTEL · TAVERN · DINING',
      signColors: isNorthernPort
        ? { bg: '#1a2c2b', border: '#e0ba68', text: '#f8f0dc' }
        : { bg: '#2d1814', border: '#dca958', text: '#f9e9cb' },
      keepLitAtNight: true,
      stairCutout: { x: stairX, z: stairZ, w: 1.9, d: 4.8 },
      windows: {
        back: [-3.4, 2.2],
        left: [-2.4, 2.0],
        right: [-2.4, 2.0],
        upperBack: [-4.0, 0.2, 4.0],
        upperLeft: [-2.4, 2.0],
        upperRight: [-2.4, 2.0]
      },
      openFrontDoors: 'saloon'
    });
    const g = b.group;
    const fy = b.floorY;
    const uy = b.upperY;

    // 1st Floor Tavern Bar, Piano & Tables
    addCounter(g, m, -1.2, fy, -2.5, { length: 6.4, depth: 0.88, isBar: true, colliders });
    addStockedShelf(g, m, -1.2, fy, -4.6, { width: 6.2, style: 'bar', colliders });
    addPiano(g, m, -5.6, fy, 1.8, { rotY: Math.PI / 2, colliders });
    addTableAndChairs(g, m, -1.2, fy, 1.6, { chairs: 3, round: true, colliders });
    addTableAndChairs(g, m, 2.4, fy, 1.6, { chairs: 3, round: true, colliders });
    addPotbellyStove(g, m, lighting, -5.6, fy, -2.8, { colliders });

    // Walkable Staircase & 2nd Floor Hotel Rooms (both rooms fully walled with framed doors!)
    addStaircase(g, m, colliders, walkableSurfaces, {
      x: stairX, y: fy, z: stairZ, width: 1.6, runLength: 4.8, riseHeight: b.wallHeight + 0.11,
      leftRail: true, rightRail: false
    });
    // Safety railings beside and at front edge of stairwell on 2nd floor
    addBox(g, 0.1, 1.0, 4.9, m.woodDark, stairX - 0.96, uy + 0.5, stairZ, { cast: false });
    addWorldCollider(colliders, g, stairX - 0.96, uy + 0.6, stairZ, 0.18, 1.15, 4.9);
    addBox(g, 2.15, 1.0, 0.1, m.woodDark, stairX + 0.08, uy + 0.5, stairZ + 2.45, { cast: false });
    addWorldCollider(colliders, g, stairX + 0.08, uy + 0.6, stairZ + 2.45, 2.15, 1.15, 0.18);

    // Room 1 (Back-Left: x ∈ [-6.7, -1.8], z ∈ [-5.2, -0.6]) — framed door at x = -4.2
    addInteriorWall(g, m, colliders, {
      x: -4.25, y: uy, z: -0.6, length: 4.95, height: b.secondStoryHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.0, doorWidth: 1.3, wallMat: m.woodClapboard
    });
    // Dividing wall between Room 1 and Room 2
    addInteriorWall(g, m, colliders, {
      x: -1.8, y: uy, z: -2.85, length: 4.7, height: b.secondStoryHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    // Room 2 (Back-Center: x ∈ [-1.8, +2.8], z ∈ [-5.2, -0.6]) — framed door at x = +0.5 & right closing wall!
    addInteriorWall(g, m, colliders, {
      x: 0.5, y: uy, z: -0.6, length: 4.78, height: b.secondStoryHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.0, doorWidth: 1.3, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: 2.8, y: uy, z: -2.85, length: 4.7, height: b.secondStoryHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addBed(g, m, -4.8, uy, -3.4, { blanketMat: m.clothRed, colliders });
    addDresser(g, m, -5.8, uy, -1.8, { rotY: Math.PI / 2, hasWashbasin: true, colliders });
    addBed(g, m, 0.2, uy, -3.4, { blanketMat: m.clothNavy, colliders });
    addNightstand(g, m, 1.5, uy, -4.1, { colliders });
    addLantern(g, m, lighting, -0.5, uy + b.secondStoryHeight - 0.52, 2.2, { intensity: 11, distance: 15, alwaysOn: true });
    cityGroup.add(g);
  }

  // --- HERO 5: HARBOR CUSTOMS & MARSHAL COURTHOUSE ---
  {
    const lx = isNorthernPort ? 68 : 68;
    const lz = isNorthernPort ? 14.8 : -14.8;
    const b = createEnterableBuilding({
      width: 12.6,
      depth: 10.0,
      wallHeight: 3.9,
      porchDepth: 1.8,
      wallMat: isNorthernPort ? m.limestone : m.brickRed,
      trimMat: isNorthernPort ? m.woodDark : m.limestone,
      roofMat: m.slateRoof,
      foundationMat: m.limestone,
      porchMat: m.sidewalk,
      roofStyle: 'flat_parapet',
      falseFront: true,
      falseFrontHeight: 1.5,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: isNorthernPort ? Math.PI : 0,
      signTitle: isNorthernPort ? 'HALCYON CUSTOMS HOUSE' : 'CUSTOMS & MARSHAL',
      signSubtitle: isNorthernPort ? 'HARBORMASTER · PORT LAW & JAIL' : 'PORT AUTHORITY · LAW & JAIL',
      signColors: { bg: '#1b222c', border: '#d8b263', text: '#f6ead4' },
      windows: {
        back: [-3.4, 3.4],
        left: [-3.2, 1.8],
        right: [-3.2, 1.8]
      },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;

    // Front Marshal/Customs Hall + Enclosed Marshal's Back Office (Back-Left) + Two Flush-Enclosed Iron-Bar Jail Cells (Back-Right)
    addTableAndChairs(g, m, -2.4, fy, 1.8, { chairs: 2, round: false, width: 1.9, depth: 0.9, colliders });
    addStockedShelf(g, m, -5.6, fy, 1.8, { width: 3.2, rotY: Math.PI / 2, style: 'books', colliders });
    addPotbellyStove(g, m, lighting, 4.6, fy, 2.6, { colliders });

    // Enclosed Marshal's Private Office / Armory (x ∈ [-6.02, -0.38], z ∈ [-4.72, -1.75]) — also forms the solid left wall of Cell 1!
    addInteriorWall(g, m, colliders, {
      x: -0.38, y: fy, z: -3.25, length: 3.18, height: b.wallHeight, axis: 'z',
      hasDoor: false, wallMat: m.woodClapboard
    });
    addInteriorWall(g, m, colliders, {
      x: -3.22, y: fy, z: -1.75, length: 5.84, height: b.wallHeight, axis: 'x',
      hasDoor: true, doorOffset: 0.7, doorWidth: 1.3, wallMat: m.woodClapboard
    });
    addBed(g, m, -4.9, fy, -3.5, { rotY: 0, blanketMat: m.clothNavy, colliders });
    addDresser(g, m, -2.4, fy, -4.25, { hasWashbasin: true, colliders });
    addCrate(g, m, -1.1, fy, -4.1, { size: 0.68, rotY: 0.15, colliders });
    addLantern(g, m, lighting, -3.2, fy + b.wallHeight - 0.55, -3.2, { intensity: 9, distance: 10, alwaysOn: true });

    // Two flush-enclosed Jail Cells (x ∈ [-0.38, +6.02], sealed against partition wall, back wall, and right exterior wall!)
    addJailCell(g, m, 1.22, fy, -3.24, { width: 3.2, depth: 2.96, height: b.wallHeight, rightBars: true, colliders });
    addJailCell(g, m, 4.42, fy, -3.24, { width: 3.2, depth: 2.96, height: b.wallHeight, colliders });
    addLantern(g, m, lighting, 2.6, fy + b.wallHeight - 0.55, -0.8, { intensity: 11, distance: 14, alwaysOn: true });
    cityGroup.add(g);
  }

  // --- HERO 6: WESTGATE LIVERY STABLES & SMITHY ---
  {
    const lx = -74;
    const lz = isNorthernPort ? -14.8 : 14.8;
    const b = createEnterableBuilding({
      width: 14.0,
      depth: 10.8,
      wallHeight: 5.2,
      porchDepth: 0,
      hasWoodFloor: false,
      hasCeilingBeams: true,
      doorWidth: 3.6,
      doorHeight: 3.4,
      wallMat: isNorthernPort ? m.woodPineLog : m.woodRed,
      trimMat: m.woodDark,
      roofMat: isNorthernPort ? m.slateRoof : m.shingles,
      roofStyle: 'pitched',
      falseFront: false,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: isNorthernPort ? 0 : Math.PI, // Facing onto Main Ave
      signTitle: isNorthernPort ? 'HALCYON SHIPWRIGHTS & LIVERY' : 'WESTGATE LIVERY & SMITHY',
      signSubtitle: isNorthernPort ? 'TIMBER · IRONWORK · HORSES' : 'HORSES · WAGONS · IRONWORK',
      windows: {
        back: [-3.8, 3.8],
        left: [-2.2, 2.2],
        right: [-2.2, 2.2]
      },
      openFrontDoors: 'barn'
    });
    const g = b.group;
    // Forge & Anvil bay
    addBox(g, 2.2, 1.15, 1.7, m.stone, -4.6, 0.58, -3.4);
    addWorldCollider(colliders, g, -4.6, 0.6, -3.4, 2.3, 1.2, 1.8);
    addBox(g, 1.2, 0.72, 0.55, m.iron, -3.1, 0.36, -1.6);
    addWorldCollider(colliders, g, -3.1, 0.4, -1.6, 1.25, 0.8, 0.6);
    // 3 Horse Stalls along east wall
    for (let s = 0; s < 3; s++) {
      const sz = -3.0 + s * 2.8;
      addBox(g, 3.6, 1.35, 0.14, m.woodDark, 4.9, 0.68, sz - 1.35);
      addWorldCollider(colliders, g, 4.9, 0.7, sz - 1.35, 3.6, 1.4, 0.22);
      addBox(g, 1.2, 0.45, 1.1, m.hay, 5.8, 0.22, sz);
    }
    // Walkable Hayloft + Climbable Wooden Ladder
    const loftY = 2.85;
    addBox(g, 13.6, 0.2, 4.0, m.woodWeathered, 0, loftY, -3.2);
    addWalkableFloor(walkableSurfaces, g, 0, -3.2, 13.6, 4.0, loftY + 0.1);
    addLadder(g, m, ladders, { x: -1.8, y: 0, z: -1.1, height: loftY + 0.1, rotY: 0 });
    cityGroup.add(g);
  }

  // --- HERO 7: ENTERABLE BARBER & SHAVING PARLOR (Right on Main Cobblestone Ave!) ---
  {
    const lx = isNorthernPort ? 7.5 : -16.8;
    const lz = -13.8;
    const b = createEnterableBuilding({
      width: 8.6,
      depth: 8.8,
      wallHeight: 3.7,
      porchDepth: 1.6,
      wallMat: isNorthernPort ? m.woodWhite : m.woodClapboard,
      trimMat: isNorthernPort ? m.woodBlueClapboard : m.woodDark,
      roofMat: m.slateRoof,
      foundationMat: m.limestone,
      porchMat: m.sidewalk,
      roofStyle: 'pitched',
      falseFront: true,
      falseFrontHeight: 1.25,
      mats: m,
      lighting,
      colliders,
      walkableSurfaces,
      x: wx(lx),
      y: wy(lx, lz),
      z: wz(lz),
      rotY: 0,
      signTitle: isNorthernPort ? 'HALCYON BARBER PARLOR' : 'MERRICK BARBER SHOP',
      signSubtitle: 'SHAVES · HAIRCUTS · TONICS',
      signColors: { bg: '#201816', border: '#d9a45b', text: '#faf0dc' },
      windows: { back: [0], left: [0], right: [0] },
      openFrontDoors: 'ajar'
    });
    const g = b.group;
    const fy = b.floorY;
    addBarberStation(g, m, 0.2, fy, -1.6, { rotY: 0, colliders });
    addBarberStation(g, m, -2.6, fy, -1.6, { rotY: 0, colliders });
    addBox(g, 2.8, 0.025, 2.0, m.rugRed, 0.2, fy + 0.06, 1.4, { cast: false });
    addPotbellyStove(g, m, lighting, 3.2, fy, -2.8, { colliders });
    addStockedShelf(g, m, 3.65, fy, 0.4, { width: 2.8, rotY: -Math.PI / 2, style: 'store', colliders });
    addLantern(g, m, lighting, 0.0, fy + b.wallHeight - 0.55, 0.2, { intensity: 11, distance: 12, alwaysOn: true });
    addBarberPole(cityGroup, m, wx(lx - 3.6), wy(lx - 3.6, lz + 5.6) + 0.16, wz(lz + 5.6), { colliders });
    registerBarberShopInteractable(interactables, g, {
      id: `barber_${settlementId}`,
      title: isNorthernPort ? 'Halcyon Barber & Shaving Parlor' : 'Merrick Tonsorial & Barber Shop',
      settlementId,
      settlementName: name,
      localX: 0.2,
      localY: fy,
      localZ: -0.6,
      standLocalX: 0.2,
      standLocalY: fy,
      standLocalZ: 1.5,
      localFaceYaw: 0,
      radius: 3.1
    });
    cityGroup.add(g);
  }

  // =========================================================================
  // 3. DENSE EASTERN FILLER / FACADE BUILDINGS (Distinct Palettes & Layouts per Port City!)
  // =========================================================================
  const fillers = isNorthernPort
    ? [
        // Cape Halcyon: Maritime New England white/blue/sage clapboard & granite trade port
        // West-North Block (flanking Northern Maritime Bank)
        { lx: -45.5, lz: -13.8, rotY: 0, w: 9.6, d: 9.4, stories: 2, wall: m.woodWhite, trim: m.woodBlueClapboard, roof: 'pitched', awning: m.clothNavy, title: 'HALCYON SAILMAKERS', sub: 'CANVAS · RIGGING · ROPE', seed: 101 },
        { lx: -16.8, lz: -13.8, rotY: 0, w: 9.2, d: 9.4, stories: 3, wall: m.woodBlueClapboard, trim: m.woodWhite, roof: 'mansard', awning: m.clothCream, title: 'NORTHERN CHART HOUSE', sub: 'MAPS · COMPASS · OPTICS', seed: 102 },
        { lx: -40.5, lz: -25.8, rotY: Math.PI, w: 13.0, d: 8.6, stories: 2, wall: m.woodSageClapboard, trim: m.woodWhite, roof: 'pitched', hasShop: false, seed: 103 },
        { lx: -22.5, lz: -25.8, rotY: Math.PI, w: 14.5, d: 8.6, stories: 2, wall: m.limestone, trim: m.stone, roof: 'flat_parapet', awning: m.clothGreen, title: 'CAPE BOARDING HOUSE', seed: 104 },

        // Center-North Block (flanking The Albatross Inn at lx=22 & facing Rail Ave)
        { lx: 36.5, lz: -13.8, rotY: 0, w: 9.2, d: 9.2, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'mansard', awning: m.clothGreen, title: 'HALCYON APOTHECARY', seed: 106 },
        { lx: 13.5, lz: -25.8, rotY: Math.PI, w: 12.2, d: 8.6, stories: 2, wall: m.woodBlueClapboard, trim: m.woodWhite, roof: 'pitched', awning: m.clothNavy, title: 'THE NORTHERN CHRONICLE', sub: 'SHIPPING PRESS & TELEGRAPH', seed: 107 },
        { lx: 29.8, lz: -25.8, rotY: Math.PI, w: 14.0, d: 8.6, stories: 3, wall: m.limestone, trim: m.stone, roof: 'flat_parapet', title: 'TIMBER & FUR FACTORS', seed: 108 },

        // East-North Harbor Block (North harbor warehouses facing East toward sea!)
        { lx: 69.5, lz: -14.5, rotY: Math.PI / 2, w: 10.4, d: 15.5, stories: 3, wall: m.woodPineLog, trim: m.woodDark, roof: 'pitched', hasShop: false, title: 'NORTH WHARF WAREHOUSE', seed: 109 },
        { lx: 68.5, lz: -26.8, rotY: Math.PI, w: 15.5, d: 8.6, stories: 3, wall: m.woodBlueClapboard, trim: m.woodWhite, roof: 'mansard', title: 'HALCYON TRADE EXCHANGE', seed: 110 },

        // North of Rail Ave (freight depot west of Halcyon Terminus at lx=16, grain mill east)
        { lx: -24.0, lz: -46.5, rotY: 0, w: 16.0, d: 8.8, stories: 2, wall: m.woodPineLog, trim: m.woodDark, roof: 'pitched', hasShop: false, title: 'TIMBER FREIGHT SHED', seed: 111 },
        { lx: 68.0, lz: -47.0, rotY: 0, w: 15.0, d: 10.2, stories: 3, wall: m.stone, trim: m.limestone, roof: 'pitched', hasShop: false, title: 'GRANITE SALT HOUSE', seed: 112 },

        // West-South Block (facing Main Ave & South Mill St)
        { lx: -44.0, lz: 13.8, rotY: Math.PI, w: 11.2, d: 9.4, stories: 2, wall: m.woodWhite, trim: m.woodDark, roof: 'pitched', awning: m.clothNavy, title: 'HALCYON BAKERY & TEA', seed: 113 },
        { lx: -31.0, lz: 13.8, rotY: Math.PI, w: 11.2, d: 9.4, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'mansard', awning: m.clothGreen, title: 'CAPE WOOLENS & COATS', seed: 114 },
        { lx: -18.0, lz: 13.8, rotY: Math.PI, w: 11.0, d: 9.4, stories: 2, wall: m.woodSageClapboard, trim: m.woodWhite, roof: 'pitched', awning: m.clothCream, title: 'HALCYON GUNSMITH', sub: 'RIFLES · WHALING GEAR', seed: 115 },
        { lx: -41.5, lz: 26.5, rotY: 0, w: 13.5, d: 8.8, stories: 2, wall: m.woodBlueClapboard, trim: m.woodWhite, roof: 'pitched', hasShop: false, seed: 116 },
        { lx: -24.5, lz: 26.5, rotY: 0, w: 14.5, d: 8.8, stories: 2, wall: m.woodWhite, trim: m.woodDark, roof: 'pitched', hasShop: false, seed: 117 },

        // Center-South Block (flanking Halcyon Chandlery at lx=22)
        { lx: 7.5, lz: 14.2, rotY: Math.PI, w: 9.2, d: 9.4, stories: 2, wall: m.limestone, trim: m.stone, roof: 'flat_parapet', awning: m.clothNavy, title: 'SEAMEN SAVINGS', seed: 118 },
        { lx: 36.8, lz: 14.2, rotY: Math.PI, w: 9.4, d: 9.4, stories: 3, wall: m.woodWhite, trim: m.woodBlueClapboard, roof: 'mansard', awning: m.clothRed, title: 'HALCYON LYCEUM HALL', sub: 'CONCERTS · LECTURES', seed: 119 },
        { lx: 14.5, lz: 26.8, rotY: 0, w: 15.0, d: 8.8, stories: 2, wall: m.woodPineLog, trim: m.woodDark, roof: 'pitched', hasShop: false, title: 'CORDAGE & TAR WORKS', seed: 120 },
        { lx: 32.5, lz: 26.8, rotY: 0, w: 13.5, d: 8.8, stories: 2, wall: m.brickBrown, trim: m.limestone, roof: 'flat_parapet', title: 'ANCHOR & CHAIN SHOP', seed: 121 },

        // East-South Harbor Warehouse (south of Customs House at lz=14.8)
        { lx: 69.5, lz: 29.0, rotY: Math.PI / 2, w: 10.2, d: 15.5, stories: 2, wall: m.woodSageClapboard, trim: m.woodWhite, roof: 'pitched', hasShop: false, title: 'FISH & TIMBER SHED', seed: 122 },
        { lx: 69.5, lz: 52.0, rotY: Math.PI / 2, w: 12.0, d: 16.5, stories: 2, wall: m.stone, trim: m.limestone, roof: 'flat_parapet', hasShop: false, title: 'NORTHERN ICE HOUSE', seed: 123 }
      ]
    : [
        // West-North Block (flanking Outfitters & facing Rail Ave)
        { lx: -45.5, lz: -13.8, rotY: 0, w: 9.6, d: 9.4, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'flat_parapet', awning: m.clothNavy, title: 'MERRICK TAILORS', sub: 'COATS · BOOTS · HATS', seed: 1 },
        { lx: -40.5, lz: -25.8, rotY: Math.PI, w: 13.0, d: 8.6, stories: 2, wall: m.brickRed, trim: m.limestone, roof: 'flat_parapet', hasShop: false, seed: 3 },
        { lx: -22.5, lz: -25.8, rotY: Math.PI, w: 14.5, d: 8.6, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'mansard', awning: m.clothRed, title: 'RAILWAY BOARDING HOUSE', seed: 4 },

        // Center-North Block (facing Rail Ave behind Bank & Hotel)
        { lx: 13.5, lz: -25.8, rotY: Math.PI, w: 12.2, d: 8.6, stories: 3, wall: m.brickRed, trim: m.limestone, roof: 'flat_parapet', awning: m.clothNavy, title: 'THE EASTERN DISPATCH', sub: 'DAILY PRESS & TELEGRAPH', seed: 5 },
        { lx: 29.8, lz: -25.8, rotY: Math.PI, w: 14.0, d: 8.6, stories: 2, wall: m.limestone, trim: m.stone, roof: 'flat_parapet', awning: m.clothGreen, title: 'APOTHECARY & SURGEON', seed: 6 },

        // East-North Harbor Block (facing Rail Ave)
        { lx: 68.5, lz: -25.8, rotY: Math.PI, w: 15.5, d: 8.6, stories: 3, wall: m.brickRed, trim: m.limestone, roof: 'mansard', title: 'ATLANTIC SHIPPING EXCHANGE', seed: 7 },

        // North of Rail Ave (industrial rail sheds & tall brick grain/port warehouse)
        { lx: 34.0, lz: -46.5, rotY: 0, w: 16.0, d: 8.8, stories: 2, wall: m.brickSoot, trim: m.stone, roof: 'pitched', hasShop: false, title: 'FREIGHT DEPOT NO. 2', seed: 8 },
        { lx: 69.0, lz: -47.0, rotY: 0, w: 15.0, d: 10.2, stories: 4, wall: m.brickBrown, trim: m.limestone, roof: 'flat_parapet', hasShop: false, title: 'HARBOR GRAIN MILL', seed: 9 },

        // West-South Block (facing Main Ave & South Mill St)
        { lx: -44.0, lz: 13.8, rotY: Math.PI, w: 11.2, d: 9.4, stories: 3, wall: m.brickRed, trim: m.limestone, roof: 'flat_parapet', awning: m.clothRed, title: 'HARBOR BAKERY', seed: 10 },
        { lx: -31.0, lz: 13.8, rotY: Math.PI, w: 11.2, d: 9.4, stories: 2, wall: m.woodBlueClapboard, trim: m.woodClapboard, roof: 'pitched', awning: m.clothCream, title: 'DRY GOODS & DRAPERY', seed: 11 },
        { lx: -18.0, lz: 13.8, rotY: Math.PI, w: 11.0, d: 9.4, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'flat_parapet', awning: m.clothNavy, title: 'MERRICK GUNSMITH', sub: 'RIFLES · SHOTGUNS · POWDER', seed: 12 },
        { lx: -41.5, lz: 26.5, rotY: 0, w: 13.5, d: 8.8, stories: 2, wall: m.brickRed, trim: m.limestone, roof: 'pitched', hasShop: false, seed: 13 },
        { lx: -24.5, lz: 26.5, rotY: 0, w: 14.5, d: 8.8, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'mansard', hasShop: false, seed: 14 },

        // Center-South Block (facing Main Ave & South Mill St)
        { lx: 12.0, lz: 14.2, rotY: Math.PI, w: 12.0, d: 9.6, stories: 3, wall: m.brickBrown, trim: m.limestone, roof: 'flat_parapet', awning: m.clothGreen, title: 'COASTAL TEA & SPICE', seed: 15 },
        { lx: 29.0, lz: 14.5, rotY: Math.PI, w: 15.5, d: 10.2, stories: 3, wall: m.limestone, trim: m.stone, roof: 'mansard', awning: m.clothRed, title: 'MERRICK OPERA HALL', sub: 'THEATRE · CONCERTS', seed: 16 },
        { lx: 14.5, lz: 26.8, rotY: 0, w: 15.0, d: 8.8, stories: 2, wall: m.brickSoot, trim: m.stone, roof: 'flat_parapet', hasShop: false, title: 'IRONWORKS STORAGE', seed: 17 },
        { lx: 32.5, lz: 26.8, rotY: 0, w: 13.5, d: 8.8, stories: 2, wall: m.brickRed, trim: m.limestone, roof: 'flat_parapet', title: 'COPPER & BOILER SHOP', seed: 18 },

        // East-South Harbor Warehouses (facing East toward Atlantic Port!)
        { lx: 69.5, lz: 14.5, rotY: Math.PI / 2, w: 10.4, d: 15.5, stories: 3, wall: m.brickSoot, trim: m.stone, roof: 'pitched', hasShop: false, title: 'PIER WAREHOUSE A', seed: 19 },
        { lx: 69.5, lz: 27.8, rotY: Math.PI / 2, w: 10.0, d: 15.5, stories: 2, wall: m.brickBrown, trim: m.stone, roof: 'pitched', hasShop: false, title: 'PIER WAREHOUSE B', seed: 20 },
        { lx: 69.5, lz: 52.0, rotY: Math.PI / 2, w: 12.0, d: 16.5, stories: 2, wall: m.brickSoot, trim: m.stone, roof: 'flat_parapet', hasShop: false, title: 'COAL & TIMBER DEPOT', seed: 21 }
      ];

  for (const f of fillers) {
    createFacadeBuilding(cityGroup, m, colliders, {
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

  // =========================================================================
  // 4. INDUSTRIAL & CIVIC SKYLINE LANDMARKS
  // =========================================================================
  if (isNorthernPort) {
    // Cape Halcyon: White-Clapboard Seamen's Chapel on South-East + Timber Shipwright Ways on South-West + 24m Stone Lighthouse!
    addChurchSteeple(cityGroup, m, colliders, {
      x: wx(24), y: wy(24, 55), z: wz(55), rotY: Math.PI, wallMat: m.woodWhite, trimMat: m.woodBlueClapboard
    });
    // Shipwright Drydock & Timber Hull Frame under construction (South-West waterfront yard)
    {
      const sy = new THREE.Group();
      sy.position.set(wx(-31), wy(-31, 54), wz(54));
      addBox(sy, 22.0, 0.4, 12.0, m.woodWeathered, 0, 0.2, 0);
      // Heavy timber keel & curved hull ribs on drydock blocks
      addBox(sy, 17.5, 0.9, 1.4, m.woodDark, 0, 0.85, 0);
      for (let rx = -7.0; rx <= 7.0; rx += 1.75) {
        addBox(sy, 0.35, 3.6, 0.35, m.woodWarm, rx, 2.3, -2.4, { rotX: -0.35 });
        addBox(sy, 0.35, 3.6, 0.35, m.woodWarm, rx, 2.3, 2.4, { rotX: 0.35 });
        addBox(sy, 0.3, 0.3, 4.6, m.woodDark, rx, 1.1, 0);
      }
      // Tall shipwright timber gantry frame overhead
      for (const gx of [-8.8, 8.8]) {
        for (const gz of [-4.4, 4.4]) {
          addBox(sy, 0.45, 9.0, 0.45, m.woodDark, gx, 4.5, gz);
        }
        addBox(sy, 0.4, 0.45, 9.2, m.woodDark, gx, 8.9, 0);
      }
      addBox(sy, 18.4, 0.42, 0.42, m.woodDark, 0, 9.0, -4.4);
      addBox(sy, 18.4, 0.42, 0.42, m.woodDark, 0, 9.0, 4.4);
      cityGroup.add(sy);
      addWorldCollider(colliders, sy, 0, 2.5, 0, 18.5, 5.0, 9.5);
    }
    // 24m Tall White-and-Crimson Coastal Stone Lighthouse on the North-East Harbor Headland!
    {
      const lh = new THREE.Group();
      lh.position.set(wx(86), 0.18, wz(-66));
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.9, 5.5, 12), m.stone);
      base.position.y = 2.75;
      base.castShadow = base.receiveShadow = true;
      lh.add(base);
      const midWhite = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 3.25, 8.0, 12), m.woodWhite);
      midWhite.position.y = 9.5;
      midWhite.castShadow = midWhite.receiveShadow = true;
      lh.add(midWhite);
      const redBand = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.55, 4.2, 12), m.hullRed);
      redBand.position.y = 15.6;
      redBand.castShadow = true;
      lh.add(redBand);
      const topWhite = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.2, 2.8, 12), m.woodWhite);
      topWhite.position.y = 19.1;
      lh.add(topWhite);
      // Gallery deck, iron railing & glowing beacon lantern room
      const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.45, 0.42, 12), m.iron);
      gallery.position.y = 20.65;
      lh.add(gallery);
      const beaconGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.2, 10), m.windowLitAllNight);
      beaconGlass.position.y = 21.9;
      lh.add(beaconGlass);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.95, 2.6, 10), m.copperVerdi);
      cap.position.y = 24.2;
      cap.castShadow = true;
      lh.add(cap);
      addLantern(lh, m, lighting, 0, 22.1, 0, { intensity: 20, distance: 38, alwaysOn: true });
      cityGroup.add(lh);
      addWorldCollider(colliders, lh, 0, 6.0, 0, 7.6, 12.0, 7.6);
    }
  } else {
    // Port Merrick: Merrick Ironworks Foundry with twin 22m smoking brick chimneys!
    addIndustrialFoundry(cityGroup, m, colliders, smokePuffs, {
      x: wx(24), y: wy(24, 54), z: wz(54), rotY: Math.PI, name: 'MERRICK IRONWORKS'
    });

    // St. Jude's Red-Brick Church & 26m Copper-Verdigris Steeple!
    addChurchSteeple(cityGroup, m, colliders, {
      x: wx(-31), y: wy(-31, 55), z: wz(55), rotY: Math.PI, wallMat: m.brickRed, trimMat: m.limestone
    });
  }

  // =========================================================================
  // 5. ATLANTIC HARBOR PORT, WALKABLE PIERS, MOORED STEAMSHIP + INVISIBLE SEA WALL!
  // =========================================================================
  const piers = isNorthernPort
    ? [
        { z: wz(0), len: 42, w: 10.4 },   // Extra-long Northern Trade Wharf aligned with Main Ave!
        { z: wz(38), len: 30, w: 8.6 }    // Southern Timber & Fishing Pier
      ]
    : [
        { z: wz(-34), len: 33, w: 8.2 },
        { z: wz(0), len: 36, w: 9.8 },   // Grand Central Packet Pier aligned with Main Ave!
        { z: wz(36), len: 33, w: 8.2 }
      ];
  addHarborSeawallAndBarriers(cityGroup, m, colliders, {
    coastX,
    harborMinZ: wz(-80),
    harborMaxZ: wz(80),
    pierOpenings: piers.map((p) => ({ minZ: p.z - p.w / 2, maxZ: p.z + p.w / 2 })),
    getCoastlineXFn: getCoastlineX
  });

  for (const p of piers) {
    addHarborPier(cityGroup, m, lighting, colliders, walkableSurfaces, {
      coastX, z: p.z, length: p.len, width: p.w
    });
  }

  // Dockside Cargo Cranes, Stacked Freight Crates & Barrels
  if (isNorthernPort) {
    addDockCrane(cityGroup, m, colliders, coastX + 28, 0.38, wz(0) + 2.6, 0.4);
    addDockCrane(cityGroup, m, colliders, coastX + 18, 0.38, wz(38) - 2.0, -0.35);
  } else {
    addDockCrane(cityGroup, m, colliders, coastX + 22, 0.38, wz(-34) - 2.0, -0.35);
    addDockCrane(cityGroup, m, colliders, coastX + 20, 0.38, wz(36) + 2.0, 0.3);
  }

  const cargoSpots = isNorthernPort
    ? [
        [coastX - 4.5, wz(-18)], [coastX - 5.4, wz(-16.8)], [coastX - 4.2, wz(16)],
        [coastX + 10, wz(0) + 3.4], [coastX + 18, wz(0) - 3.6],
        [coastX + 8, wz(38) - 2.2], [coastX + 12, wz(38) + 2.4]
      ]
    : [
        [coastX - 4.5, wz(-18)], [coastX - 5.4, wz(-16.8)], [coastX - 4.2, wz(16)],
        [coastX + 8, wz(-34) + 2.4], [coastX + 9.2, wz(-34) + 2.2],
        [coastX + 7, wz(36) - 2.4], [coastX + 11, wz(0) - 3.6]
      ];
  for (let i = 0; i < cargoSpots.length; i++) {
    const [cx, cz] = cargoSpots[i];
    const cy = cx > coastX ? 0.38 : 0.18;
    if (i % 2 === 0) {
      addCrate(cityGroup, m, cx, cy, cz, { size: 0.92, rotY: i * 0.3, colliders });
    } else {
      addBarrel(cityGroup, m, cx, cy, cz, { colliders });
    }
  }

  // Moored 1880s Atlantic Iron-Hull Steam-Packet Ship berthed cleanly parallel alongside the Grand Central Pier!
  addDockedSteamship(cityGroup, m, smokePuffs, {
    x: coastX + (isNorthernPort ? 24 : 20),
    y: -1.65,
    z: wz(isNorthernPort ? -10.5 : 10.0),
    rotY: isNorthernPort ? Math.PI : 0
  });

  // =========================================================================
  // 6. WESTERN CARAVAN STAGING YARD & LIVED-IN STREET, HARBOR, RAIL & ALLEY PROPS
  // =========================================================================
  const yardSign = isNorthernPort ? -1 : 1;
  // Grand Port City Caravan Depot (open to main street so living NPC caravans roll in & out!)
  addCaravanStagingYard(cityGroup, m, lighting, {
    x: wx(-73),
    y: wy(-73, -16 * yardSign),
    z: wz(-16 * yardSign),
    rotY: isNorthernPort ? Math.PI : 0,
    tier: 'port_city',
    townName: name,
    colliders
  });
  addHitchingPost(cityGroup, m, wx(-66), wy(-66, 8 * yardSign), wz(8 * yardSign), 0, { colliders, interactables, title: 'Westgate Hitching Post' });
  addHitchingPost(cityGroup, m, wx(37.2), wy(37.2, -8.5), wz(-8.5), 0, { colliders, interactables, title: 'Main Street Hitching Post' });
  const campFlame = addCampfire(cityGroup, m, lighting, wx(-81), wy(-81, -18 * yardSign), wz(-18 * yardSign));
  animatedFlames.push(campFlame);

  // --- Westgate Caravan Yard & Livery Yard ---
  addWaterTrough(cityGroup, m, wx(-68.5), wy(-68.5, 7.6 * yardSign), wz(7.6 * yardSign), 0, { colliders });
  addHayBaleCluster(cityGroup, m, wx(-82.5), wy(-82.5, 11.5 * yardSign), wz(11.5 * yardSign), 0.25, { colliders });
  addWheelbarrow(cityGroup, m, wx(-65.8), wy(-65.8, 12.2 * yardSign), wz(12.2 * yardSign), 0.7, { fill: 'hay', colliders });
  addTimberStack(cityGroup, m, wx(-83.5), wy(-83.5, 18.5 * yardSign), wz(18.5 * yardSign), Math.PI / 2, { colliders });
  addCargoCluster(cityGroup, m, wx(-78.5), wy(-78.5, -10.5 * yardSign), wz(-10.5 * yardSign), 0.2, { colliders });
  addStreetSignPost(cityGroup, m, wx(-63.2), wy(-63.2, -6.4), wz(-6.4), 0, { colliders });

  // --- Main Cobblestone Avenue Sidewalks & Storefronts (y = 0.16 on sidewalks) ---
  // Market stalls outside Harbor Bakery & Coastal Tea & Spice
  addMarketStall(cityGroup, m, wx(-43.2), 0.16, wz(7.7), Math.PI, { canopyMat: m.clothRed, colliders });
  addMarketStall(cityGroup, m, wx(11.5), 0.16, wz(7.7), Math.PI, { canopyMat: m.clothGreen, colliders });
  // Civic limestone planters flanking First Atlantic Bank & Merrick Opera Hall
  addPlanterBox(cityGroup, m, wx(8.6), 0.16, wz(-7.7), { colliders });
  addPlanterBox(cityGroup, m, wx(19.4), 0.16, wz(-7.7), { colliders });
  addPlanterBox(cityGroup, m, wx(22.2), 0.16, wz(7.7), { colliders });
  addPlanterBox(cityGroup, m, wx(35.8), 0.16, wz(7.7), { colliders });
  // Horse watering troughs beside Outfitters & Iron Anchor Saloon
  addWaterTrough(cityGroup, m, wx(-22.2), 0.16, wz(-7.6), 0, { colliders });
  addWaterTrough(cityGroup, m, wx(40.2), 0.16, wz(-7.6), 0, { colliders });
  // Cast-iron street water pumps, mail postboxes, newsstands & notice boards
  addStreetWaterPump(cityGroup, m, wx(-51.2), 0.16, wz(-7.5), 0, { colliders });
  addStreetWaterPump(cityGroup, m, wx(-9.8), 0.16, wz(7.5), Math.PI, { colliders });
  addMailPostBox(cityGroup, m, wx(3.6), 0.16, wz(-7.4), { colliders });
  addMailPostBox(cityGroup, m, wx(60.2), 0.16, wz(-7.4), { colliders });
  addNewsstandRack(cityGroup, m, wx(-9.6), 0.16, wz(-7.5), 0, { colliders });
  addNewsstandRack(cityGroup, m, wx(13.5), 0.0, wz(-30.8), Math.PI, { colliders });
  addNoticeBoard(cityGroup, m, wx(76.2), 0.16, wz(-7.6), -0.25, { colliders });
  registerWantedBoardInteractable(interactables, wx(76.2), 0.16, wz(-7.6), {
    id: `wanted_board_main_${settlementId}`,
    title: `${name} Marshal Notice Board`,
    settlementId,
    settlementName: name
  });
  addNoticeBoard(cityGroup, m, wx(85.2), 0.18, wz(-9.6), -Math.PI / 2, { colliders });
  registerWantedBoardInteractable(interactables, wx(85.2), 0.18, wz(-9.6), {
    id: `wanted_board_harbor_${settlementId}`,
    title: `${name} Harbor Notice Board`,
    settlementId,
    settlementName: name
  });
  // Intersection directional street signposts
  addStreetSignPost(cityGroup, m, wx(-9.2), 0.16, wz(-6.2), 0, { colliders });
  addStreetSignPost(cityGroup, m, wx(43.2), 0.16, wz(6.2), Math.PI / 2, { colliders });
  // Sidewalk wooden benches & storefront barrels/sacks/crates
  addWoodenBench(cityGroup, m, wx(-37.8), 0.16, wz(-7.6), 0, { colliders });
  addWoodenBench(cityGroup, m, wx(-14.2), 0.16, wz(-7.6), 0, { colliders });
  addWoodenBench(cityGroup, m, wx(25.2), 0.16, wz(-7.6), 0, { colliders });
  addWoodenBench(cityGroup, m, wx(-26.8), 0.16, wz(7.6), Math.PI, { colliders });
  addWoodenBench(cityGroup, m, wx(58.5), 0.16, wz(7.6), Math.PI, { colliders });
  addFlourSacks(cityGroup, m, wx(-37.5), 0.16, wz(8.2), 0.2, { colliders });
  addFlourSacks(cityGroup, m, wx(-14.2), 0.16, wz(8.2), -0.3, { colliders });
  addBarrel(cityGroup, m, wx(-48.6), 0.16, wz(-8.1), { colliders });
  addBarrel(cityGroup, m, wx(-47.8), 0.16, wz(-8.2), { colliders });
  addCrate(cityGroup, m, wx(-13.2), 0.16, wz(-8.2), { size: 0.72, rotY: 0.18, colliders });
  addHandcart(cityGroup, m, wx(53.8), 0.06, wz(10.5), 0.35, { colliders });

  // --- Harbor Promenade & All 3 Atlantic Piers ---
  // Promenade benches facing the Atlantic Ocean + planters
  for (const bz of [-24, -12, 14, 24]) {
    addWoodenBench(cityGroup, m, wx(94.8), 0.18, wz(bz), Math.PI / 2, { colliders });
  }
  addPlanterBox(cityGroup, m, wx(87.2), 0.18, wz(-6.8), { colliders });
  addPlanterBox(cityGroup, m, wx(87.2), 0.18, wz(6.8), { colliders });
  // Loaded cargo drays, handcarts, freight clusters & timber along Harbor Quay & Warehouses
  addFlatbedDray(cityGroup, m, wx(86.2), 0.18, wz(21.5), 0.08, { cargo: 'barrels', colliders });
  addFlatbedDray(cityGroup, m, wx(86.8), 0.18, wz(-44.0), -0.1, { cargo: 'crates', colliders });
  addHandcart(cityGroup, m, wx(89.5), 0.18, wz(-17.5), -0.5, { colliders });
  addCargoCluster(cityGroup, m, wx(82.5), 0.0, wz(15.2), 0.15, { colliders });
  addCargoCluster(cityGroup, m, wx(82.5), 0.0, wz(28.5), -0.25, { colliders });
  addTimberStack(cityGroup, m, wx(83.2), 0.0, wz(51.5), 0, { colliders });
  addMaritimeGear(cityGroup, m, wx(94.2), 0.18, wz(47.5), 0.4, { colliders });
  addMaritimeGear(cityGroup, m, wx(94.0), 0.18, wz(-48.0), -0.3, { colliders });
  // Pier-deck props (y = 0.38 on timber pier decks)
  addLuggagePile(cityGroup, m, coastX + 16, 0.38, wz(-3.1), 0.2, { colliders });
  addLuggagePile(cityGroup, m, coastX + 27, 0.38, wz(-2.9), -0.4, { colliders });
  addMaritimeGear(cityGroup, m, coastX + 8.5, 0.38, wz(3.1), 0.15, { colliders });
  addWoodenBench(cityGroup, m, coastX + 21, 0.38, wz(-3.6), 0, { colliders });
  if (isNorthernPort) {
    addHandcart(cityGroup, m, coastX + 34.0, 0.38, wz(2.4), Math.PI / 2 + 0.12, { colliders });
    addCargoCluster(cityGroup, m, coastX + 14.0, 0.38, wz(38) - 2.0, 0.3, { colliders });
    addTimberStack(cityGroup, m, coastX + 24.0, 0.38, wz(38) - 2.0, Math.PI / 2, { colliders });
    addMaritimeGear(cityGroup, m, coastX + 10.5, 0.38, wz(38) + 2.2, -0.5, { colliders });
  } else {
    addHandcart(cityGroup, m, coastX + 12.5, 0.38, wz(-34) - 2.1, Math.PI / 2 + 0.18, { colliders });
    addCargoCluster(cityGroup, m, coastX + 16.5, 0.38, wz(-34) + 1.8, -0.2, { colliders });
    addMaritimeGear(cityGroup, m, coastX + 27.5, 0.38, wz(-34) + 2.0, 0.6, { colliders });
    addCargoCluster(cityGroup, m, coastX + 14.0, 0.38, wz(36) - 1.9, 0.3, { colliders });
    addTimberStack(cityGroup, m, coastX + 25.5, 0.38, wz(36) - 2.0, Math.PI / 2, { colliders });
    addMaritimeGear(cityGroup, m, coastX + 10.5, 0.38, wz(36) + 2.1, -0.5, { colliders });
  }

  // --- Union Rail Depot Platform & Rail Avenue ---
  const depX = isNorthernPort ? 16 : -18;
  addLuggagePile(cityGroup, m, wx(depX - 8.5), 0.32, wz(-52.2), 0.25, { colliders });
  addLuggagePile(cityGroup, m, wx(depX + 8.8), 0.32, wz(-52.4), -0.35, { colliders });
  addWoodenBench(cityGroup, m, wx(depX - 5.2), 0.32, wz(-51.6), Math.PI, { colliders });
  addWoodenBench(cityGroup, m, wx(depX + 5.2), 0.32, wz(-51.6), Math.PI, { colliders });
  addHandcart(cityGroup, m, wx(depX - 11.2), 0.0, wz(-42.5), 0.6, { colliders });
  addFlatbedDray(cityGroup, m, wx(isNorthernPort ? -10.5 : 22.5), 0.0, wz(-43.8), Math.PI / 2 - 0.08, { cargo: 'crates', colliders });
  addTimberStack(cityGroup, m, wx(45.5), 0.0, wz(-44.5), Math.PI / 2, { colliders });
  addFlourSacks(cityGroup, m, wx(58.8), 0.0, wz(-44.0), 0.4, { colliders });

  // --- South Mill Street, Industrial/Shipwright Yard & Residential Back Alleys ---
  if (isNorthernPort) {
    addTimberStack(cityGroup, m, wx(-18.5), 0.0, wz(45.2), 0, { colliders });
    addTimberStack(cityGroup, m, wx(-43.0), 0.0, wz(45.2), 0.2, { colliders });
    addMaritimeGear(cityGroup, m, wx(-24.0), 0.0, wz(44.6), 0.3, { colliders });
    addWoodenBench(cityGroup, m, wx(17.2), 0.0, wz(45.5), Math.PI, { colliders });
    addWoodenBench(cityGroup, m, wx(30.8), 0.0, wz(45.5), Math.PI, { colliders });
  } else {
    addIndustrialOreCart(cityGroup, m, wx(12.2), 0.0, wz(44.8), 0.15, { colliders });
    addIndustrialOreCart(cityGroup, m, wx(15.2), 0.0, wz(45.2), -0.1, { colliders });
    addIronPipeBundle(cityGroup, m, wx(35.8), 0.0, wz(45.2), Math.PI / 2, { colliders });
    addWheelbarrow(cityGroup, m, wx(28.5), 0.0, wz(44.8), -0.8, { fill: 'coal', colliders });
    addCoalBin(cityGroup, m, wx(20.5), 0.0, wz(45.0), Math.PI, { colliders });
    // Church plaza benches
    addWoodenBench(cityGroup, m, wx(-24.2), 0.0, wz(45.5), Math.PI, { colliders });
    addWoodenBench(cityGroup, m, wx(-37.8), 0.0, wz(45.5), Math.PI, { colliders });
  }
  addFlatbedDray(cityGroup, m, wx(34.5), 0.0, wz(33.2), Math.PI / 2 + 0.05, { cargo: 'lumber', colliders });
  addCargoCluster(cityGroup, m, wx(7.2), 0.0, wz(32.8), 0.25, { colliders });
  // Lived-in tenement alley clotheslines & coal bins
  addClothesline(cityGroup, m, wx(-31.5), 0.0, wz(20.3), 0, { span: 7.4, colliders });
  addClothesline(cityGroup, m, wx(-31.5), 0.0, wz(-20.5), 0, { span: 6.8, colliders });
  addCoalBin(cityGroup, m, wx(-46.8), 0.0, wz(20.4), Math.PI / 2, { colliders });
  addCoalBin(cityGroup, m, wx(-15.5), 0.0, wz(20.4), -Math.PI / 2, { colliders });

  // Cast-iron gas lamps along Main Ave, Rail Ave, Mill St, and Harbor Promenade
  const lampCoords = [
    [-52, -6.2], [-22, -6.2], [6, -6.2], [40, -6.2], [78, -6.2],
    [-52, 6.2], [-22, 6.2], [6, 6.2], [40, 6.2], [78, 6.2],
    [-34, -31.2], [14, -31.2], [58, -31.2],
    [-34, 33.2], [18, 33.2], [58, 33.2],
    [87, -54], [87, -18], [87, 18], [87, 54]
  ];
  for (const [lx, lz] of lampCoords) {
    addGasLampPost(cityGroup, m, lighting, colliders, wx(lx), wy(lx, lz) + 0.14, wz(lz), {
      intensity: 11,
      distance: 19
    });
  }

  scene.add(cityGroup);

  return {
    name,
    group: cityGroup,
    walkableSurfaces,
    ladders,
    animatedFlames,
    smokePuffs
  };
}
