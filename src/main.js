import * as THREE from 'three';
import { WORLD_CONFIG } from './config/worldConfig.js';
import { DayNightLighting } from './world/lighting.js';
import { buildEasternTerrain, getTerrainHeight } from './world/terrain.js';
import { getMacroWorld } from './world/macroWorld.js';
import { createCreekWater } from './world/water.js';
import { createVillageMaterialLibrary } from './world/textures.js';
import { createWorldFeatureManager } from './world/worldFeatures.js';
import { createWildlifeSystem } from './world/wildlife.js';
import { DEFAULT_CHARACTER_TRAITS } from './character/characterSchema.js';
import { createCharacterRig } from './character/characterRig.js';
import { DEFAULT_HORSE_TRAITS } from './character/horseSchema.js';
import { createHorseRig } from './character/horseRig.js';
import { createWagonManager } from './vehicles/wagonManager.js';
import { createNpcWorldSimulation } from './npc/npcWorldSim.js';
import { createNpcHydrator } from './npc/npcHydrator.js';
import { buildPlayerVisibleSnapshot, createNpcMemoryStore } from './npc/npcMemory.js';
import { PlayerController } from './controls/playerController.js';
import { createCharacterCreator } from './ui/characterCreator.js';
import { createOutfitterShop } from './ui/outfitterShop.js';
import { createBarberShop } from './ui/barberShop.js';
import { createProvisionsShop } from './ui/provisionsShop.js';
import { createSurvivalUI } from './ui/survivalUI.js';
import { createHUD } from './ui/hud.js';
import { createAudioManager } from './audio/audioManager.js';
import { createSurvivalState } from './survival/survivalState.js';
import { applyRunCache, clearRunCache, loadRunCache, loadUserSettings, saveRunCache, saveUserSettings } from './survival/saveCache.js';
import { createCampfireSystem } from './survival/campfireSystem.js';
import { createWetnessFX } from './survival/wetnessFX.js';
import { createGoldPanningSystem } from './survival/goldPanning.js';
import { createCombatSystem } from './combat/combatSystem.js';
import { createCombatUI } from './combat/combatUI.js';
import { createPhysicalGearRenderer } from './combat/gearModels.js';
import { createContractSystem } from './livelihoods/contractSystem.js';
import { createStableSystem } from './livelihoods/stableSystem.js';
import { createStableShop } from './ui/stableShop.js';
import { createHerdWorldSimulation } from './herds/herdWorldSim.js';
import { HerdHydrator } from './herds/herdHydrator.js';

const container = document.getElementById('app');

// Renderer setup with stylized filmic tone mapping & soft shadows (cap pixelRatio at 1.25 for smooth 60 FPS on HiDPI)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

// Scene & Camera (wide atmospheric FOV, extended far plane for vast frontier vistas & distant peaks)
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1450);

// Shared world registries across all settlements, villages, wonders & infrastructure
const colliders = [];
const walkableSurfaces = [];
const ladders = [];
const animatedFlames = [];
const smokePuffs = [];
const interactables = [];

const lighting = new DayNightLighting(scene);
const sharedMats = createVillageMaterialLibrary(lighting);

// 1. Chunked Multi-LOD Streaming 40 km x 25 km Multi-Biome Terrain, Forests, Cacti & Boulders
const terrainStreamer = buildEasternTerrain(scene, colliders);

// 2. Streaming Atlantic Ocean, 7 Natural Lakes, 6 Frontier Rivers & All Waterfalls
const water = createCreekWater(scene, lighting);

// 3. Data-Driven Streaming Settlements, Native American Villages & 10 3D Exploration Wonders
const worldFeatures = createWorldFeatureManager(scene, lighting, sharedMats, {
  colliders,
  walkableSurfaces,
  ladders,
  animatedFlames,
  smokePuffs,
  interactables
});

// Build Port Merrick immediately so cobblestones, buildings & harbor frame the Character Creator on frame 0!
const spawnAnchor = WORLD_CONFIG.settlements.portMerrick.spawn;
terrainStreamer.update({ x: spawnAnchor.x, z: spawnAnchor.z }, { burstImmediate: true });
worldFeatures.ensureBuiltNear(spawnAnchor.x, spawnAnchor.z);

// 4. Modular Stylized Player Character Rig (spring hair/beard physics + multi-zone hitboxes) & Starting Horse Rig
const characterRig = createCharacterRig(DEFAULT_CHARACTER_TRAITS);
scene.add(characterRig.group);

const horseRig = createHorseRig(DEFAULT_HORSE_TRAITS);
scene.add(horseRig.group);

// 4b. Complex Interactable Wagons (1-Horse Buckboard & Buggy, 2-Horse Prairie Schooner, 4-Horse Concord Stagecoach)
const wagonManager = createWagonManager(scene, lighting);

// Subtle warm portrait key/fill light active ONLY during Creator & Shop Fitting (keep visible=true always so NUM_POINT_LIGHTS never changes & triggers shader recompile freeze!)
const creatorFillLight = new THREE.PointLight(0xfff0d8, 2.35, 9.5, 1.2);
creatorFillLight.visible = true;
const _fillLightTarget = new THREE.Vector3();
scene.add(creatorFillLight);

// 5. Controls, Creator Orbit Camera, 1st/3rd Person Camera, Horse Riding, Wagon Driving & Developer Fly Mode
const controller = new PlayerController(
  camera,
  renderer.domElement,
  colliders,
  walkableSurfaces,
  ladders,
  {
    dynamicColliderFn: terrainStreamer.getNearbyColliders,
    onTeleport: (x, z) => {
      terrainStreamer.update({ x, z }, { burstImmediate: true });
      worldFeatures.ensureBuiltNear(x, z);
    },
    characterRig,
    horseRig,
    wagonManager,
    interactables,
    startInCreator: true
  }
);
scene.add(controller.getLeadRopeMesh());
controller.snapToGround();

// Spawn showcase interactable wagons along Port Merrick Main Cobblestone Ave (plus Hollowbrook & Ashford Creek!)
// Ground-safe support height: ALWAYS honors bridge decks & approach ramps over deep riverbeds,
// and allows cobblestones, sidewalks & docks within 1.15m of terrain while NEVER snapping NPCs/wagons onto roofs!
const sampleSupportY = (x, z, refY = null) => {
  const groundY = getTerrainHeight(x, z);
  const bridgeY = controller._getBridgeSurfaceHeight(x, z);
  if (bridgeY !== null) {
    return bridgeY;
  }
  const cappedRef = refY !== null ? Math.min(refY, groundY + 1.15) : groundY + 1.15;
  const sup = controller._getSupportHeight(x, z, cappedRef);
  return sup > groundY + 1.65 ? groundY : sup;
};
creatorFillLight.position.set(
  camera.position.x + (controller.position.x - camera.position.x) * 0.25,
  controller.position.y + 0.15,
  camera.position.z + (controller.position.z - camera.position.z) * 0.25
);

// 6. Off-Screen Dynamic Frontier NPC Simulation & Pooled 3D NPC Hydrator (Phase 1 + Phase 2!)
const npcSim = createNpcWorldSimulation();
const npcHydrator = createNpcHydrator(scene, npcSim, {
  lighting,
  getSupportHeight: (x, z, refY) => sampleSupportY(x, z, refY),
  collidesHorizontal: (x, y, z, r, cx, cz, ig) => controller._collidesHorizontal(x, y, z, r, cx, cz, ig),
  colliders,
  terrainStreamer
});
controller.setNpcHydrator(npcHydrator);

// 7. Survival State, Campfire System, Specific Gold Panning Claims, Shops, HUD & Procedural Audio
const survivalState = createSurvivalState();
const campfireSystem = createCampfireSystem({
  scene,
  sharedMats,
  lighting,
  animatedFlames,
  onToast: (msg, tone) => survivalState.pushToast(msg, tone)
});
const wetnessFX = createWetnessFX(scene);
const goldPanning = createGoldPanningSystem({ scene, sharedMats, survivalState });

const hud = createHUD(lighting, controller, renderer, terrainStreamer, npcSim, npcHydrator);
const audio = createAudioManager({ animatedFlames });
const savedRun = loadRunCache();
const userSettings = loadUserSettings();
let onboardingStarted = Boolean(savedRun?.onboardingDone);
let cacheSaveAccum = 0;
let suppressRunSave = false;

function persistRunNow() {
  if (suppressRunSave || survivalState.isDead || controller.isInCreator()) return false;
  return saveRunCache({
    characterRig,
    horseRig,
    controller,
    survivalState,
    lighting,
    npcSim,
    combat,
    locationTitle: document.getElementById('hud-title')?.textContent || 'The Frontier',
    onboardingDone: onboardingStarted
  });
}

function runPortMerrickOnboarding() {
  if (onboardingStarted) return;
  onboardingStarted = true;
  const cues = [
    { delay: 2200, msg: 'Welcome to Port Merrick (1865). Visit the Outfitter & Mercantile across the street to spend your $45 on a Trail Pack, clothing, or a Gold Pan.', tone: 'warm' },
    { delay: 9500, msg: 'Tip: Check the Notice Board or talk [E] to a Caravan Master to head West — or pan starter gold at Merrick Falls (~220m NW).', tone: 'info' },
    { delay: 17500, msg: 'Press [M] for the 40 km Frontier Map, [I] for your Satchel, or [Esc] anytime for the Controls Cheat Sheet & Settings.', tone: 'info' }
  ];
  for (const cue of cues) {
    setTimeout(() => {
      if (!survivalState.isDead && !controller.isInPortraitMode()) {
        survivalState.pushToast(cue.msg, cue.tone);
      }
    }, cue.delay);
  }
}

const characterCreator = createCharacterCreator({
  characterRig,
  horseRig,
  controller,
  lighting,
  savedRun,
  onResumeSavedRun: (cached) => {
    const ok = applyRunCache(cached, {
      characterRig,
      horseRig,
      controller,
      survivalState,
      lighting,
      npcSim,
      combat,
      terrainStreamer,
      worldFeatures
    });
    if (ok) {
      characterCreator.dismissForResume();
      controller.requestPointerLock();
      survivalState.pushToast(
        `Welcome back, ${characterRig.traits?.name || 'Traveler'} — resumed Day ${Math.floor(survivalState.daysSurvived)} in ${cached.locationTitle || 'the frontier'}.`,
        'good'
      );
    }
  },
  onDiscardSavedRun: () => {
    clearRunCache();
  },
  onDone: () => {
    clearRunCache();
    persistRunNow();
    runPortMerrickOnboarding();
  }
});
const npcMemory = createNpcMemoryStore();
npcSim.bindMemoryStore(npcMemory);

const survivalUI = createSurvivalUI({
  survivalState,
  controller,
  characterRig,
  lighting,
  npcSim,
  npcMemory,
  campfireSystem,
  goldPanning,
  audio
});

const combat = createCombatSystem({
  scene,
  camera,
  controller,
  characterRig,
  survivalState,
  npcHydrator,
  audio,
  colliders,
  terrainStreamer
});
const combatUI = createCombatUI({ combatSystem: combat, controller });
const physicalGear = createPhysicalGearRenderer({ characterRig, horseRig, survivalState });
npcHydrator.bindWitnessSystems({
  npcMemory,
  getPlayerSnapshot: () => buildPlayerVisibleSnapshot({ characterRig, survivalState, combat, controller })
});
const stableSystem = createStableSystem({
  scene,
  wagonManager,
  npcSim,
  npcMemory,
  interactables,
  colliders,
  getSupportHeight: sampleSupportY
});
npcSim.bindStableSystem(stableSystem);
const contractSystem = createContractSystem({ npcSim, survivalState, characterRig, npcMemory, stableSystem });
const herdSim = createHerdWorldSimulation({ npcSim });
const herdHydrator = new HerdHydrator(scene, herdSim, {
  onToast: (msg, tone) => survivalState.pushToast(msg, tone === 'success' ? 'good' : (tone || 'info')),
  onTramplePlayer: (dmg, cause) => {
    survivalState.applyDamage(dmg, cause, { bleedDelta: 1.5, limpSec: 4.5 });
    audio.foley.playHurtSound?.();
  }
});
herdHydrator.bindSystems({
  npcHydrator,
  stableSystem,
  survivalState,
  campfireProvider: () => {
    const out = npcHydrator.getActiveCampfirePositions ? npcHydrator.getActiveCampfirePositions() : [];
    const nearFire = campfireSystem.getNearestCampfire(controller.position, 14);
    if (nearFire) out.push({ x: nearFire.x, z: nearFire.z });
    return out;
  }
});
npcHydrator.bindHerdSystems(herdSim, herdHydrator);
npcHydrator.bindStableSystem(stableSystem, wagonManager);
combat.setHerdHydrator(herdHydrator);
contractSystem.bindHerdSystems({ herdSim, herdHydrator, npcHydrator });

const wildlife = createWildlifeSystem({
  scene,
  getCarcasses: (out) => {
    npcHydrator.getActiveCarcasses(out);
    herdHydrator.getActiveCarcasses(out);
    return out;
  },
  onToast: (msg, tone) => survivalState.pushToast(msg, tone)
});
combat.setWildlifeSystem(wildlife);

const stableShop = createStableShop({
  stableSystem,
  survivalState,
  contractSystem,
  wagonManager,
  controller,
  audio,
  npcMemory,
  npcHydrator,
  getPlayerVisible: () => buildPlayerVisibleSnapshot({ characterRig, survivalState, combat, controller })
});
survivalState.bindNearbyWagonResolver(() =>
  (controller.activeWagon && (controller.activeWagon.isOwned || controller.activeWagon.isRented))
    ? controller.activeWagon
    : wagonManager.findNearestPlayerWagon(controller.position, 22)
);
hud.bindDialogueSystems({
  characterRig,
  survivalState,
  combat,
  npcMemory,
  contractSystem,
  wagonManager,
  stableSystem,
  herdSim,
  herdHydrator
});

npcHydrator.onNpcFireShot = (shot) => combat.fireNpcShot(shot);
npcHydrator.onOutlawAlert = (msg) => combatUI.showAlert(msg, 5.0);
npcHydrator.onWitnessAlert = (msg) => survivalState.pushToast(msg, 'danger');
npcHydrator.onGunshotNotified = (pos) => {
  npcMemory.recordGunshot(pos, performance.now() * 0.001);
  wildlife.notifyGunshot(pos);
};

const devAmbushBtn = document.getElementById('dev-spawn-ambush');
if (devAmbushBtn) {
  devAmbushBtn.addEventListener('click', () => {
    controller.setDevMode(false);
    const fx = -Math.sin(controller.yaw);
    const fz = -Math.cos(controller.yaw);
    npcHydrator.spawnOutlawAmbushNear(controller.position, fx, fz);
    controller.requestPointerLock();
  });
}

let outfitterShop = null;
const provisionsShop = createProvisionsShop({
  survivalState,
  controller,
  audio,
  onOpenWardrobe: (shopRef) => {
    const outfitter = interactables.find(
      (it) => it.type === 'outfitter_shop' && it.settlementName === shopRef?.settlementName
    ) || shopRef;
    outfitterShop?.open(outfitter);
  }
});
outfitterShop = createOutfitterShop({
  characterRig,
  controller,
  survivalState,
  audio,
  onOpenProvisions: (shopRef, tabId = 'provisions') => provisionsShop.open(shopRef, tabId)
});
const barberShop = createBarberShop({
  characterRig,
  controller,
  survivalState,
  audio
});

controller.onOpenCreator = () => characterCreator.open();
controller.onOpenShop = (shop) => outfitterShop.open(shop);
controller.onOpenProvisions = (shop) => provisionsShop.open(shop, 'provisions');
controller.onOpenBarber = (shop) => barberShop.open(shop);
controller.onOpenWantedBoard = (board) => hud.openWantedBoard(board);
controller.queryStealableAsset = (pos) => stableSystem.queryNearbyStealableAsset(pos);
controller.onStealAsset = (asset) => {
  if (!asset) return;
  if (asset.kind === 'corral_horse') {
    stableSystem.stealCorralHorse(asset.settlementId, asset.record.id, survivalState, npcHydrator, controller.position);
  } else if (asset.kind === 'stable_wagon') {
    stableSystem.stealStableWagon(asset.settlementId, asset.record.id, survivalState, npcHydrator, controller.position);
  }
};
controller.isGameplayBlocked = () =>
  survivalState.isDead ||
  provisionsShop.isOpen() ||
  stableShop.isOpen() ||
  barberShop.isOpen() ||
  hud.isWantedBoardOpen?.() ||
  survivalUI.isAnyModalOpen();
controller.getStaminaRatio = () => survivalState.stamina / 100;
controller.getLegImpairment = () => survivalState.getLegImpairmentFactor(Boolean(combat.getEquippedWeaponSpec()?.twoHanded));
controller.hasLimp = () => controller.getLegImpairment() > 0.35;
controller.getShiverFactor = () => {
  const cold = survivalState.bodyTemp < 24 ? Math.min(1, (24 - survivalState.bodyTemp) / 18) : 0;
  const frost = survivalState.getMaxFrostbite ? Math.min(1, survivalState.getMaxFrostbite() / 65) : 0;
  return Math.max(cold, frost);
};
controller.isWeaponArmed = () => combat.isArmed();
controller.isWeaponAiming = () => combat.isAiming();
controller.onHorseFollowToast = (msg, tone) => survivalState.pushToast(msg, tone);
controller.onDroverWhoop = () => {
  const dirX = Math.sin(controller.horseYaw);
  const dirZ = Math.cos(controller.horseYaw);
  controller.startAction('whoop', {
    duration: 0.68,
    label: 'Drover’s Whoop',
    upperBodyOnly: true,
    cancellable: false,
    gazeFollow: 0.50
  });
  const res = herdHydrator.notifyDroverWhoop(controller.horsePosition, dirX, dirZ);
  audio.foley.playConsumeSound?.('whistle');
  if (res.movedCattle > 0) {
    survivalState.pushToast(`"HYAH! GIT ALONG!" — pushed ${res.movedCattle} head forward!`, 'good');
  } else if (res.spookedHorses > 0) {
    survivalState.pushToast('Your whoop startled nearby wild horses!', 'warn');
  } else {
    survivalState.pushToast('"HYAH!" (Drover\'s Whoop — ride near cattle to push the herd forward.)', 'info');
  }
};
controller.onToggleLasso = () => {
  const hadRope = Boolean(herdHydrator.ropedEntity);
  camera.getWorldDirection(_playerLookDir);
  if (!hadRope) {
    controller.startAction('lasso_throw', {
      duration: 0.52,
      label: 'Casting Lasso',
      upperBodyOnly: true,
      cancellable: false,
      gazeFollow: 0.52,
      onComplete: () => {
        camera.getWorldDirection(_playerLookDir);
        herdHydrator.toggleLasso(controller.position, _playerLookDir, survivalState);
      }
    });
  } else {
    herdHydrator.toggleLasso(controller.position, _playerLookDir, survivalState);
  }
};
controller.onYankLasso = () => {
  if (herdHydrator.ropedEntity) {
    controller.startAction('lasso_yank', {
      duration: 0.45,
      label: 'Yanking Lasso',
      upperBodyOnly: true,
      cancellable: false,
      gazeFollow: 0.58
    });
  }
  herdHydrator.yankLasso();
};
controller.onToggleCrewBar = () => {
  hud.toggleCrewBar();
};
controller.onTryWildHorseTame = () => {
  const res = herdHydrator.tryStartWildHorseTame(controller.position);
  return Boolean(res?.ok || res?.active);
};
controller.isBreakInActive = () => Boolean(herdHydrator.breakIn);
controller.onBreakInSpace = () => herdHydrator.handleBreakInSpace();
controller.getCaravanToFollow = () => {
  const activeId = contractSystem.getActiveCaravanGroupId();
  if (activeId !== -1) {
    const grp = npcSim.groups.find((g) => g.id === activeId);
    if (grp) return grp;
  }
  // Fallback: nearest caravan or merchant convoy within 65m
  let best = null;
  let bestD = 65;
  for (let i = 0; i < npcSim.groups.length; i++) {
    const g = npcSim.groups[i];
    if (g.kind !== 'caravan' && g.kind !== 'merchant_convoy') continue;
    const d = Math.hypot(controller.position.x - g.x, controller.position.z - g.z);
    if (d < bestD) { bestD = d; best = g; }
  }
  return best;
};
controller.onFallImpact = (impactSpeed) => {
  if (controller.devMode || survivalState.isDead) return;
  const dmg = survivalState.applyFallImpact(impactSpeed, document.getElementById('hud-title')?.textContent || 'the frontier');
  if (dmg > 0) audio.foley.playHurtSound?.();
};
controller.getExtraInteractionPrompt = () => {
  // 0a. Nearby Caravan & Wagon Yard -> Buy/Rent/Sell finite conserved wagons!
  const nearYard = stableSystem.getNearestWagonYard(controller.position, 15.5);
  if (nearYard) {
    return {
      key: 'E',
      text: `Caravan & Wagon Yard — ${nearYard.settlementName} (${nearYard.wagons.length} wagons)`,
      onTrigger: () => stableShop.open(nearYard.settlementId, { mode: 'wagon_yard' })
    };
  }
  // 0b. Nearby Livery & Stables Corral / Barn -> Buy/Sell finite horses or take Horse Delivery jobs!
  const nearStable = stableSystem.getNearestStable(controller.position, 17.5);
  if (nearStable) {
    return {
      key: 'E',
      text: `Livery & Stables — ${nearStable.settlementName} (${nearStable.horses.length} horses)`,
      onTrigger: () => stableShop.open(nearStable.settlementId, { mode: 'stable' })
    };
  }
  // 0b. Nearby Harvestable Carcass, Wild Horse Taming, or Unbranded Cattle Branding!
  const nearAnimal = herdHydrator.getNearestInteractableAnimal(controller.position, 4.8);
  if (nearAnimal) {
    if (nearAnimal.kind === 'harvest_animal') {
      return {
        key: 'E',
        text: nearAnimal.label.replace(/^\[E\]\s*/, ''),
        onTrigger: () => {
          controller.startAction('harvest', {
            duration: 1.45,
            label: 'Harvesting Meat & Hide',
            upperBodyOnly: false,
            lockMovement: true,
            cancellable: true,
            gazeFollow: 0.86,
            onComplete: () => herdHydrator.harvestDeadAnimal(nearAnimal.entity, survivalState),
            onCancel: () => survivalState.pushToast('Stopped harvesting.', 'info')
          });
        }
      };
    }
    if (nearAnimal.kind === 'tame_wild_horse') {
      return {
        key: 'T',
        text: nearAnimal.label.replace(/^\[T\]\s*/, '') + ' (Press [T] to Break In · [L] Lasso first to calm)',
        onTrigger: () => herdHydrator.tryStartWildHorseTame(controller.position)
      };
    }
    if (nearAnimal.kind === 'brand_cattle') {
      return {
        key: 'E',
        text: nearAnimal.label.replace(/^\[E\]\s*/, '') + ' (Near campfire or ranch pen)',
        onTrigger: () => herdHydrator.brandNearbyCattle(controller.position, survivalState)
      };
    }
  }
  // 0c. Nearby Harvestable Small Game (Jackrabbit / River Mallard Duck)
  const nearSmall = wildlife.getNearestHarvestableSmallGame(controller.position, 4.0);
  if (nearSmall) {
    return {
      key: 'E',
      text: nearSmall.label,
      onTrigger: () => {
        controller.startAction('harvest', {
          duration: 1.15,
          label: `Harvesting ${nearSmall.entity.label}`,
          upperBodyOnly: false,
          lockMovement: true,
          cancellable: true,
          gazeFollow: 0.85,
          onComplete: () => {
            if (wildlife.harvestSmallGame(nearSmall.entity, survivalState)) {
              audio.foley.playConsumeSound?.('eat');
            }
          }
        });
      }
    };
  }
  // 1. Nearby Campfire -> Collect Ready Cooked Food/Coffee OR Open Campfire Cooking & Resting
  const fire = campfireSystem.getNearestCampfire(controller.position, 3.6);
  if (fire) {
    const fState = campfireSystem.getStationState(fire);
    if (fState && fState.readyCount > 0) {
      return {
        key: 'E',
        text: `Collect Ready Food / Coffee (${fState.readyCount}) from Campfire`,
        onTrigger: () => {
          controller.startAction('campfire_tend', {
            duration: 0.95,
            label: 'Collecting Cooked Food from Fire',
            upperBodyOnly: false,
            lockMovement: true,
            cancellable: true,
            gazeFollow: 0.84,
            onComplete: () => {
              const res = campfireSystem.collectReadyItems(fire, survivalState);
              if (res.ok) {
                audio.foley.playConsumeSound?.('campfire');
                survivalState.pushToast(`Collected ${res.collected.length} cooked item${res.collected.length > 1 ? 's' : ''} from the fire!`, 'good');
              }
            }
          });
        }
      };
    }
    const cookingNote = fState && fState.cookingCount > 0 ? ` (${fState.cookingCount} cooking...)` : '';
    return {
      key: 'E',
      text: `Tend Campfire — Cook (Skillet / Stick), Boil Coffee & Rest${cookingNote}`,
      onTrigger: () => survivalUI.openCampfire(fire)
    };
  }
  // 2. Nearby Gold Panning Claim or River Shallow
  const panSpot = goldPanning.queryPanningSpot(controller.position);
  if (panSpot) {
    if (survivalState.hasItem('gold_pan')) {
      const remNote = panSpot.kind === 'claim' ? ` · ${Math.ceil(panSpot.remainingRichPans)} rich pans left` : '';
      return {
        key: 'E',
        text: `Pan for Gold — ${panSpot.name} (${panSpot.tierLabel}${remNote})`,
        onTrigger: () => survivalUI.startPanning(panSpot)
      };
    }
    if (survivalState.hasItem('canteen_empty') || survivalState.thirst < 94) {
      return {
        key: 'E',
        text: `Drink / Refill Canteen at ${panSpot.riverName} · (Need Iron Gold Pan $8 to pan ${panSpot.name})`,
        onTrigger: () => {
          controller.startAction('forage', {
            duration: 0.95,
            label: `Drinking from ${panSpot.riverName}`,
            upperBodyOnly: false,
            lockMovement: true,
            cancellable: true,
            gazeFollow: 0.80,
            onComplete: () => {
              if (survivalState.refillCanteen(panSpot.riverName)) {
                audio.foley.playConsumeSound?.('drink');
              }
            }
          });
        }
      };
    }
    return {
      key: 'E',
      text: `${panSpot.name} (${panSpot.tierLabel}) — Buy Iron Gold Pan ($8) at General Store to pan here`,
      onTrigger: () => survivalUI.showToast('Visit any Outfitter / General Store counter to buy an Iron Gold Pan ($8)!', 'info')
    };
  }
  // 3. Nearby Lake or Settlement Well -> Refill Canteen / Drink
  const waterSrc = goldPanning.queryFreshWaterSource(controller.position);
  if (waterSrc && (survivalState.hasItem('canteen_empty') || survivalState.thirst < 94)) {
    return {
      key: 'E',
      text: survivalState.hasItem('canteen_empty')
        ? `Refill Brass Canteen & Drink — ${waterSrc.name}`
        : `Drink Fresh Water — ${waterSrc.name}`,
      onTrigger: () => {
        controller.startAction('forage', {
          duration: 0.95,
          label: `Refilling at ${waterSrc.name}`,
          upperBodyOnly: false,
          lockMovement: true,
          cancellable: true,
          gazeFollow: 0.80,
          onComplete: () => {
            if (survivalState.refillCanteen(waterSrc.name)) {
              audio.foley.playConsumeSound?.('drink');
            }
          }
        });
      }
    };
  }
  // 4. Wilderness Natural Foraging (Deadfall Branches for Campfires/Splints/Crutches & Wild Yarrow/Sage Herbs!)
  if (!controller.isMounted && !controller.activeWagon && !survivalState.isIndoors && survivalState.lastTelemetry.waterDepth <= 0.25) {
    const px = controller.position.x;
    const pz = controller.position.z;
    const mw = getMacroWorld();
    const plateau = mw.querySettlementPlateau?.(px, pz);
    const inTownCore = Boolean(plateau && plateau.inside);
    if (!inTownCore && px < mw.getCoastlineX(pz) - 5) {
      const cx = Math.floor(px / 16);
      const cz = Math.floor(pz / 16);
      const hash = Math.abs((cx * 73856093) ^ (cz * 19349663)) % 100;
      const biomeId = survivalState.lastTelemetry.biomeId || 'easternSeaboard';
      const nearRiver = Boolean(mw.queryRiver(px, pz)?.dist < 28);
      let forageKind = null;
      if (nearRiver || biomeId === 'denseForest' || biomeId === 'mountainRidges') {
        forageKind = hash < 68 ? 'wood' : (hash < 92 ? 'herbs' : null);
      } else if (biomeId === 'rollingBorderlands' || biomeId === 'easternSeaboard') {
        forageKind = hash < 48 ? 'wood' : (hash < 86 ? 'herbs' : null);
      } else if (biomeId === 'greatPlains') {
        forageKind = hash < 34 ? 'wood' : (hash < 82 ? 'herbs' : null);
      } else if (biomeId === 'redRockMesas') {
        forageKind = hash < 28 ? 'wood' : (hash < 64 ? 'herbs' : null);
      }
      if (forageKind) {
        const cellKey = `${forageKind}:${cx}:${cz}`;
        const prevTs = survivalState._forageCooldowns.get(cellKey) || 0;
        if (Date.now() - prevTs >= 55000) {
          const isWood = forageKind === 'wood';
          return {
            key: 'E',
            text: isWood
              ? 'Forage Deadfall Branches (Campfire Fuel · Field Splint · Crutch)'
              : 'Forage Wild Yarrow & Sage (Herbal Poultice · Salve · Compress)',
            onTrigger: () => {
              controller.startAction('forage', {
                duration: 1.15,
                label: isWood ? 'Gathering Deadfall Branches' : 'Gathering Wild Yarrow & Sage',
                upperBodyOnly: false,
                lockMovement: true,
                cancellable: true,
                gazeFollow: 0.86,
                onComplete: () => {
                  const res = survivalState.forageWilderness(forageKind, cellKey);
                  if (res.ok) audio.foley.playConsumeSound?.('eat');
                  else if (res.reason) survivalState.pushToast(res.reason, 'info');
                },
                onCancel: () => survivalState.pushToast('Stopped foraging.', 'info')
              });
            }
          };
        }
      }
    }
  }
  return null;
};

// Apply persisted user settings (Mouse Sensitivity, Master Volume, Graphics Quality Preset)
function applyQualityPreset(preset) {
  const mode = ['high', 'balanced', 'performance'].includes(preset) ? preset : 'high';
  if (mode === 'performance') {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 0.85));
    renderer.shadowMap.enabled = false;
    camera.far = 780;
  } else if (mode === 'balanced') {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.0));
    renderer.shadowMap.enabled = true;
    camera.far = 1080;
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    renderer.shadowMap.enabled = true;
    camera.far = 1450;
  }
  camera.updateProjectionMatrix();
  lighting.syncFarPlane(camera.far);
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function stepBackToNearestTrail() {
  const mw = getMacroWorld();
  const px = controller.position.x;
  const pz = controller.position.z;
  let bestX = WORLD_CONFIG.settlements.portMerrick.spawn.x;
  let bestZ = WORLD_CONFIG.settlements.portMerrick.spawn.z;
  let bestDistSq = Infinity;
  let bestLabel = 'Port Merrick Road';

  // Scan frontier trails for the closest safe point
  if (Array.isArray(mw.trails)) {
    for (let t = 0; t < mw.trails.length; t++) {
      const pts = mw.trails[t]?.points;
      if (!pts) continue;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const dx = pt.x - px;
        const dz = pt.z - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = pt.x;
          bestZ = pt.z;
          bestLabel = mw.trails[t].name || 'the nearest frontier trail';
        }
      }
    }
  }
  // Also compare against settlement centers
  for (let i = 0; i < mw.settlements.length; i++) {
    const s = mw.settlements[i];
    const dx = s.x - px;
    const dz = s.z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = s.x;
      bestZ = s.z;
      bestLabel = s.name;
    }
  }

  terrainStreamer.update({ x: bestX, z: bestZ }, { burstImmediate: true });
  worldFeatures.ensureBuiltNear(bestX, bestZ);
  const safeY = controller._getBridgeSurfaceHeight(bestX, bestZ) ?? getTerrainHeight(bestX, bestZ);
  if (controller.activeWagon) {
    controller.activeWagon.position.set(bestX, safeY, bestZ);
    controller.activeWagon.speed = 0;
  }
  controller.horsePosition.set(bestX + 2.2, safeY, bestZ + 1.8);
  controller.position.set(bestX, safeY + controller.eyeHeight, bestZ);
  controller.velocity.set(0, 0, 0);
  controller.grounded = true;
  survivalState.pushToast(`Stepped safely back onto ${bestLabel}.`, 'good');
  persistRunNow();
}

controller.mouseSensitivity = userSettings.mouseSensitivity;
audio.engine.setMasterVolume(userSettings.masterVolume);
applyQualityPreset(userSettings.qualityPreset);

hud.bindPauseSettings({
  initial: userSettings,
  onSensitivityChange: (val) => {
    userSettings.mouseSensitivity = val;
    controller.mouseSensitivity = val;
    saveUserSettings(userSettings);
  },
  onVolumeChange: (vol) => {
    userSettings.masterVolume = vol;
    audio.engine.ensureInitialized();
    audio.engine.setMasterVolume(vol);
    saveUserSettings(userSettings);
  },
  onQualityChange: (q) => {
    userSettings.qualityPreset = q;
    applyQualityPreset(q);
    saveUserSettings(userSettings);
    survivalState.pushToast(`Graphics preset set to ${q[0].toUpperCase() + q.slice(1)}.`, 'info');
  },
  onUnstuck: () => stepBackToNearestTrail(),
  onSaveNow: () => {
    const ok = persistRunNow();
    if (ok) survivalState.pushToast('Progress cached — safe to reload anytime.', 'good');
    return ok;
  },
  onNewRun: () => {
    suppressRunSave = true;
    if (_debouncedSaveTimer) {
      clearTimeout(_debouncedSaveTimer);
      _debouncedSaveTimer = null;
    }
    clearRunCache();
    window.location.reload();
  }
});

// Immediately wipe run cache on Permadeath (No Mercy), and cache immediately on purchases / tab close
let _debouncedSaveTimer = null;
survivalState.onChange((st) => {
  if (st.isDead) {
    clearRunCache();
    return;
  }
  if (_debouncedSaveTimer) clearTimeout(_debouncedSaveTimer);
  _debouncedSaveTimer = setTimeout(() => {
    _debouncedSaveTimer = null;
    persistRunNow();
  }, 100);
});
window.addEventListener('beforeunload', () => persistRunNow());
window.addEventListener('pagehide', () => persistRunNow());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') persistRunNow();
});

// Auto-resume living cached run immediately on reload so players never lose progress
if (savedRun) {
  const resumed = applyRunCache(savedRun, {
    characterRig,
    horseRig,
    controller,
    survivalState,
    lighting,
    npcSim,
    combat,
    terrainStreamer,
    worldFeatures
  });
  if (resumed) {
    characterCreator.dismissForResume();
    survivalState.pushToast(
      `Welcome back, ${characterRig.traits?.name || 'Traveler'} — resumed Day ${Math.floor(survivalState.daysSurvived)} in ${savedRun.locationTitle || 'the frontier'}.`,
      'good'
    );
  }
}

// Resize handling (keeps creator frustum framing aligned cleanly)
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  lighting.syncFarPlane(camera.far);
  renderer.setSize(window.innerWidth, window.innerHeight);
  controller.handleResize();
});

// Main loop
const clock = new THREE.Clock();
let elapsed = 0;
const _playerLookDir = new THREE.Vector3();
const _playerHandTmp = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  const eqSpec = combat.getEquippedWeaponSpec();
  const drawState = combat.getDrawState();
  characterRig.setAimingPose(
    Boolean(eqSpec) && !controller.isInPortraitMode(),
    Boolean(eqSpec?.twoHanded),
    combat.getAimHand(),
    combat.isAiming()
  );
  characterRig.setDrawPose(
    drawState.active && !controller.isInPortraitMode(),
    drawState.progress,
    drawState.source,
    drawState.twoHanded,
    drawState.hand
  );
  physicalGear.sync(drawState);

  controller.update(dt);
  combat.update(dt);

  // Keep subtle warm studio/fitting fill light tracking active Creator OR Shop subject, fade intensity to 0 in gameplay
  // (Keep creatorFillLight.visible = true permanently so WebGL never recompiles all scene shaders on transition!)
  if (controller.isInPortraitMode()) {
    const focus = controller._creatorCurrentWorld;
    _fillLightTarget.set(
      camera.position.x + (focus.x - camera.position.x) * 0.24,
      focus.y + 0.72,
      camera.position.z + (focus.z - camera.position.z) * 0.24
    );
    creatorFillLight.position.lerp(_fillLightTarget, Math.min(1, dt * 10));
    const targetIntensity = controller.isInShop() ? 3.2 : 2.35;
    creatorFillLight.intensity = THREE.MathUtils.lerp(creatorFillLight.intensity, targetIntensity, Math.min(1, dt * 6));
  } else if (creatorFillLight.intensity > 0) {
    creatorFillLight.intensity = THREE.MathUtils.lerp(creatorFillLight.intensity, 0, Math.min(1, dt * 8));
    if (creatorFillLight.intensity < 0.02) {
      creatorFillLight.intensity = 0;
    }
  }

  terrainStreamer.update(controller.position);
  worldFeatures.update(controller.position);
  const prevSimDays = npcSim.simDays;
  npcSim.update(dt, lighting.paused ? 0 : lighting.cycleSpeed);
  herdSim.update(dt, lighting.paused ? 0 : lighting.cycleSpeed);
  const simDaysDelta = Math.max(0, npcSim.simDays - prevSimDays);
  survivalState.update(dt, { controller, lighting, characterRig, animatedFlames });
  contractSystem.update(dt, controller.position);
  stableSystem.update(dt, controller.position, simDaysDelta);
  stableSystem.updateExtraHorses(dt, controller.position, controller.horsePosition, controller.horseYaw);
  goldPanning.update(dt, controller.position, simDaysDelta);
  campfireSystem.update(dt);
  characterRig.setWetnessVisuals(survivalState.wetnessZones);
  wetnessFX.update(dt, { controller, survivalState, characterRig });
  const pYaw = controller.activeWagon ? controller.activeWagon.yaw : (controller.isMounted ? controller.horseYaw : controller.bodyYaw);
  const pSpeed = controller.activeWagon ? Math.abs(controller.activeWagon.speed) : (controller.isMounted ? Math.abs(controller._horseSpeed) : controller._lastHorizontalSpeed);
  wildlife.update(dt, controller.position, pSpeed);
  camera.getWorldDirection(_playerLookDir);
  npcHydrator.update(dt, controller.position, lighting.timeHours, {
    playerSpeed: pSpeed,
    playerDirX: Math.sin(pYaw),
    playerDirZ: Math.cos(pYaw),
    playerMountedOrWagon: Boolean(controller.isMounted || controller.activeWagon),
    playerWeaponArmed: combat.isArmed(),
    playerWeaponAiming: combat.isAiming(),
    playerLookDir: _playerLookDir,
    activeCaravanGroupId: contractSystem.getActiveCaravanGroupId()
  });
  const handPosForLasso = characterRig.getRightHandWorldPosition ? characterRig.getRightHandWorldPosition(_playerHandTmp) : null;
  herdHydrator.update(dt, {
    playerPos: controller.isMounted ? controller.horsePosition : controller.position,
    playerSpeed: pSpeed,
    playerHeadingYaw: pYaw,
    playerIsMounted: controller.isMounted,
    playerHandPos: handPosForLasso,
    cowboyRiders: npcHydrator.getCowboyRiderPositions()
  });
  lighting.update(dt, camera.position);
  water.update(elapsed, camera.position);

  // Animate campfire flames
  for (let i = 0; i < animatedFlames.length; i++) {
    const s = 1 + Math.sin(elapsed * 14 + i) * 0.12 + Math.cos(elapsed * 21 + i * 2) * 0.08;
    animatedFlames[i].scale.set(1, s, 1);
  }

  // Animate foundry chimney, steam locomotive, and steamship funnel smoke puffs
  for (let i = 0; i < smokePuffs.length; i++) {
    const p = smokePuffs[i];
    const t = (elapsed * p.speed + p.phase) % 1.0;
    const ease = t * (2 - t);
    p.mesh.position.set(
      p.baseX + p.driftX * t * t,
      p.baseY + p.rise * ease,
      p.baseZ + p.driftZ * t + Math.sin(elapsed * 1.4 + i) * 0.45 * t
    );
    const fade = Math.sin(t * Math.PI);
    const sc = p.baseScale * (0.45 + t * 2.1) * Math.max(0.05, fade);
    p.mesh.scale.setScalar(sc);
  }

  hud.update(dt);
  survivalUI.update(dt);
  combatUI.update(dt);
  audio.update(dt, { controller, lighting });

  // Periodic Permadeath-safe run cache autosave (every ~5s while alive in gameplay)
  if (!survivalState.isDead && !controller.isInCreator()) {
    cacheSaveAccum += dt;
    if (cacheSaveAccum >= 5.0) {
      cacheSaveAccum = 0;
      persistRunNow();
    }
  }

  renderer.render(scene, camera);
}

animate();
