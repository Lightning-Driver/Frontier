// Finite Macro World Herd Simulation (Buffalo, Wild & Branded Longhorn Cattle, Wild Horses)
// - Zero infinite animal spawns: every herd is a finite persistent macro entity with individual animals.
// - Merges 1-to-1 with NpcWorldSimulation's GROUP_KIND.COWBOYS groups on wide unmarked open-plains routes.
// - Organic breeding when fertile male + female coexist (capped to realistic frontier carrying capacity).
// - Manages Player's gathered/branded cattle herd, hired cowboys (hirable anywhere!), crew workload &
//   toughness-scaled complaints, prestige reactivity, and individual/crew mounted orders.

import { getMacroWorld } from '../world/macroWorld.js';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import {
  buildPolylineRoute,
  generatePlainsCattleRoute,
  nudgeToDryLand,
  sampleRouteAt,
  sanitizeWildernessPolyline
} from '../npc/npcRoutes.js';
import { NPC_FACTION, NPC_ROLE, NPC_STATE, createSeededRng } from '../npc/npcRegistry.js';
import { NPC_JOB, NPC_JOB_META } from '../npc/npcSocial.js';
import { GROUP_KIND } from '../npc/npcWorldSim.js';
import { ANIMAL_SPECIES, BRAND_LABELS, createAnimalRecord } from './animalSchema.js';

export const PLAYER_CREW_GROUP_ID = -99;

export const CREW_ORDER = Object.freeze({
  FLANK: 'flank',     // Ride wings & drag behind herd (default driving formation)
  HOLD: 'hold',       // Smooth circular grazing orbit around herd
  GATHER: 'gather',   // Actively fetch strays & push loose cattle back into center
  RALLY: 'rally'      // Form tight on Trail Boss / defend against rustlers
});

export const INDIVIDUAL_ORDER = Object.freeze({
  GO: 'go',                   // Push forward / advance on point or flank
  STAY: 'stay',               // Hold position / circle graze right here
  FETCH_STRAY: 'fetch_stray', // Chase down targeted stray animal & drive it back
  FOLLOW: 'follow'            // Ride close on player's flank
});

const WORLD_CAPS = Object.freeze({
  [ANIMAL_SPECIES.BUFFALO]: 115,
  [ANIMAL_SPECIES.LONGHORN]: 110,
  [ANIMAL_SPECIES.WILD_HORSE]: 38
});

// Town officials & shopkeepers cannot be hired away from their posts
const UNHIRABLE_JOBS = new Set([
  NPC_JOB.TAILOR,
  NPC_JOB.BARTENDER,
  NPC_JOB.BANKER,
  NPC_JOB.MARSHAL,
  NPC_JOB.BLACKSMITH,
  NPC_JOB.STATIONMASTER,
  NPC_JOB.MERCHANT,
  NPC_JOB.TRIBAL_SCOUT,
  NPC_JOB.TRIBAL_HUNTER,
  NPC_JOB.TRIBAL_CRAFTER,
  NPC_JOB.TRIBAL_ELDER
]);

export const STOCKYARD_SETTLEMENTS = Object.freeze([
  { id: 'redwater_junction', name: 'Redwater Junction Stockyards', x: -16100, z: -1680, priceMult: 1.45, radius: 260 },
  { id: 'prairie_crossing',  name: 'Prairie Crossing Pens',        x: -15600, z: 4200,  priceMult: 1.15, radius: 240 },
  { id: 'broken_spur_ranch', name: 'Broken Spur Ranch',            x: -11600, z: 8400,  priceMult: 1.00, radius: 250 }
]);

// Wide unmarked open-plains range loops for finite Wild Plains Buffalo herds
const BUFFALO_RANGE_LOOPS = [
  { label: 'Northern Grasslands', pts: [[-14800, -4800], [-17800, -5600], [-19800, -3200], [-17400, -1400], [-14800, -4800]] },
  { label: 'Big Sky Prairie',     pts: [[-11400, -1900], [-14400, -2400], [-15200, 900], [-12200, 1400], [-11400, -1900]] },
  { label: 'Windbreak Range',     pts: [[-18400, -5800], [-21600, -6400], [-22400, -3400], [-19400, -3000], [-18400, -5800]] },
  { label: 'Sunburst Flats',      pts: [[-13200, 2600], [-16400, 2200], [-17200, 5400], [-14200, 6200], [-13200, 2600]] },
  { label: 'Buffalo Basin',       pts: [[-17400, 1200], [-20400, 400], [-21200, 3200], [-18400, 3800], [-17400, 1200]] },
  { label: 'High Meadow Plains',  pts: [[-9200, -4400], [-12200, -5200], [-13100, -2400], [-10200, -1800], [-9200, -4400]] },
  { label: 'Southern Prairie',    pts: [[-14400, 6800], [-17600, 6400], [-18400, 9400], [-15200, 9800], [-14400, 6800]] },
  { label: 'Borderland Grasses',  pts: [[-6400, -2400], [-8800, -2900], [-9400, -400], [-6900, 200], [-6400, -2400]] }
];

// Wide unmarked open-plains ranges for finite Wild Maverick Longhorn Cattle herds (unbranded & gatherable!)
const WILD_CATTLE_RANGE_LOOPS = [
  { label: 'Borderlands Brush',   pts: [[-2900, 1200], [-4600, 1600], [-4900, -100], [-3200, -400], [-2900, 1200]] },
  { label: 'Broken Spur South',   pts: [[-10200, 6800], [-12800, 6400], [-13200, 9200], [-10600, 9600], [-10200, 6800]] },
  { label: 'Prairie Draw',        pts: [[-13600, 3800], [-15800, 3000], [-16600, 5600], [-14200, 6000], [-13600, 3800]] },
  { label: 'Redwater Flats',      pts: [[-14200, -800], [-16800, -1200], [-17400, 1400], [-14800, 1800], [-14200, -800]] },
  { label: 'Longhorn Hollows',    pts: [[-8400, 2600], [-11200, 2200], [-11600, 4800], [-8800, 5200], [-8400, 2600]] },
  { label: 'Sage Creek Basin',    pts: [[-16800, 6800], [-19600, 6200], [-20200, 8800], [-17400, 9200], [-16800, 6800]] },
  { label: 'Mid-Plains Steppe',   pts: [[-10400, -1200], [-12800, -1600], [-13200, 1200], [-10800, 1600], [-10400, -1200]] }
];

// Finite Wild Horse mustang bands roaming Plains & Red-Rock Badlands
const WILD_HORSE_RANGE_LOOPS = [
  { label: 'Eastern Foothills',   pts: [[-3400, -1800], [-5200, -2400], [-5800, -600], [-3900, -200], [-3400, -1800]] },
  { label: 'Mustang Flats',       pts: [[-11800, 1600], [-14600, 800], [-15400, 3400], [-12600, 4000], [-11800, 1600]] },
  { label: 'Red-Rock Badlands',   pts: [[-20600, 4800], [-23800, 4200], [-24400, 7200], [-21200, 7800], [-20600, 4800]] },
  { label: 'High Plains Ridge',   pts: [[-16400, -3400], [-19400, -4000], [-20200, -1200], [-17200, -800], [-16400, -3400]] },
  { label: 'Painted Rim',         pts: [[-18800, 2600], [-21800, 1800], [-22400, 4600], [-19400, 5200], [-18800, 2600]] },
  { label: 'Southern Steppe',     pts: [[-12800, 7200], [-15800, 6800], [-16400, 9600], [-13400, 10000], [-12800, 7200]] }
];

export class HerdWorldSimulation {
  constructor({ npcSim = null, seed = 186599 } = {}) {
    this.macroWorld = getMacroWorld();
    this.npcSim = npcSim;
    this.rng = createSeededRng(seed);

    this.herds = [];
    this._nextHerdNum = 1;
    this._nextAnimalId = 1;
    this._sampleOut = { x: 0, z: 0, dirX: 1, dirZ: 0 };

    // Player Cattle Operation & Hired Cowboy Crew
    this.playerHerdId = null;
    this.hiredCowboyIds = [];
    this.crewOrder = CREW_ORDER.FLANK;
    this.cowboyOrders = new Map(); // Map<npcId, { order, targetAnimalId, targetX, targetZ, label, expiresAt }>
    this.leaderMode = 'player';    // 'player' | 'npc' (when working as hired hand on an NPC drive)
    this.joinedNpcDriveGroupId = null;

    // Overload & toughness complaint state
    this._overloadDuration = new Map(); // npcId -> seconds overloaded
    this._lastComplaintTime = new Map(); // npcId -> simDays

    this._accumRealDt = 0;
    this._simTickInterval = 0.22;
    this._nextBreedingCheckDay = 1.85;

    this._seedFiniteFrontierHerds();
    if (this.npcSim) {
      this.npcSim.bindHerdSimulation(this);
    }
  }

  _allocAnimal(species, opts = {}) {
    const id = this._nextAnimalId++;
    return createAnimalRecord(species, {
      id,
      seed: (186511 ^ (id * 7919)) >>> 0,
      ...opts
    });
  }

  _buildLoop(id, rawPts, label) {
    const safePts = sanitizeWildernessPolyline(rawPts, this.macroWorld, true);
    return buildPolylineRoute(id, safePts, {
      label,
      isLoop: true,
      isOpenPlains: true,
      smoothIterations: 2
    });
  }

  _seedFiniteFrontierHerds() {
    const r = this.rng;

    // 1. Seed 8 Finite Wild Plains Buffalo Herds
    for (let i = 0; i < BUFFALO_RANGE_LOOPS.length; i++) {
      const def = BUFFALO_RANGE_LOOPS[i];
      const route = this._buildLoop(`buffalo_range_${i}`, def.pts, def.label);
      const progress = r();
      sampleRouteAt(route, progress, this._sampleOut);
      const headCount = 6 + Math.floor(r() * 5); // 6..10 head
      const animals = [];
      for (let k = 0; k < headCount; k++) {
        // Guarantee at least 1 bull and 2 cows per wild herd for organic reproduction!
        const forcedGender = k === 0 ? 'bull' : (k <= 2 ? 'cow' : null);
        animals.push(this._allocAnimal(ANIMAL_SPECIES.BUFFALO, { gender: forcedGender }));
      }
      this.herds.push({
        id: `herd_${this._nextHerdNum++}`,
        species: ANIMAL_SPECIES.BUFFALO,
        name: `Plains Buffalo Herd (${def.label})`,
        brand: null,
        isWild: true,
        isPlayerHerd: false,
        cowboyGroupId: null,
        route,
        progress,
        direction: r() < 0.5 ? 1 : -1,
        isLoop: true,
        pingPong: false,
        cruiseSpeed: 1.55 + r() * 0.45,
        speed: 1.55,
        mode: 'graze', // 'graze' | 'move' | 'camp' | 'player_driven'
        modeTimer: 40 + r() * 80,
        x: this._sampleOut.x,
        z: this._sampleOut.z,
        dirX: this._sampleOut.dirX,
        dirZ: this._sampleOut.dirZ,
        animals
      });
    }

    // 2. Seed 7 Finite Wild Maverick Longhorn Cattle Herds (unbranded, gatherable & brandable!)
    for (let i = 0; i < WILD_CATTLE_RANGE_LOOPS.length; i++) {
      const def = WILD_CATTLE_RANGE_LOOPS[i];
      const route = this._buildLoop(`wild_cattle_${i}`, def.pts, def.label);
      const progress = r();
      sampleRouteAt(route, progress, this._sampleOut);
      const headCount = 4 + Math.floor(r() * 4); // 4..7 head
      const animals = [];
      for (let k = 0; k < headCount; k++) {
        const forcedGender = k === 0 ? 'bull' : (k <= 2 ? 'cow' : null);
        animals.push(this._allocAnimal(ANIMAL_SPECIES.LONGHORN, { gender: forcedGender, brand: null }));
      }
      this.herds.push({
        id: `herd_${this._nextHerdNum++}`,
        species: ANIMAL_SPECIES.LONGHORN,
        name: `Wild Longhorns (${def.label})`,
        brand: null,
        isWild: true,
        isPlayerHerd: false,
        cowboyGroupId: null,
        route,
        progress,
        direction: r() < 0.5 ? 1 : -1,
        isLoop: true,
        pingPong: false,
        cruiseSpeed: 1.45 + r() * 0.45,
        speed: 1.45,
        mode: 'graze',
        modeTimer: 50 + r() * 90,
        x: this._sampleOut.x,
        z: this._sampleOut.z,
        dirX: this._sampleOut.dirX,
        dirZ: this._sampleOut.dirZ,
        animals
      });
    }

    // 3. Merge 1-to-1 with every GROUP_KIND.COWBOYS drive in NpcWorldSimulation!
    if (this.npcSim) {
      const cowboyGroups = this.npcSim.groups.filter((g) => g.kind === GROUP_KIND.COWBOYS);
      for (let i = 0; i < cowboyGroups.length; i++) {
        const grp = cowboyGroups[i];
        const brand = grp.brand || 'broken_spur';
        const headCount = 7 + Math.floor(r() * 4); // 7..10 branded cattle per cowboy drive
        const animals = [];
        for (let k = 0; k < headCount; k++) {
          const forcedGender = k === 0 ? 'bull' : (k <= 3 ? 'cow' : null);
          animals.push(this._allocAnimal(ANIMAL_SPECIES.LONGHORN, { gender: forcedGender, brand }));
        }
        const herd = {
          id: `herd_${this._nextHerdNum++}`,
          species: ANIMAL_SPECIES.LONGHORN,
          name: `${BRAND_LABELS[brand] || 'Ranch'} Herd`,
          brand,
          isWild: false,
          isPlayerHerd: false,
          cowboyGroupId: grp.id,
          route: grp.route,
          progress: grp.progress,
          direction: grp.direction,
          isLoop: grp.isLoop,
          pingPong: grp.pingPong,
          cruiseSpeed: grp.speed || 2.3,
          speed: grp.speed || 2.3,
          mode: grp.mode === 'camp' ? 'camp' : 'move',
          modeTimer: 0,
          x: grp.x,
          z: grp.z,
          dirX: grp.dirX,
          dirZ: grp.dirZ,
          animals
        };
        grp.herdId = herd.id;
        this.herds.push(herd);
      }
    }

    // 4. Seed 6 Finite Wild Horse Mustang Bands
    for (let i = 0; i < WILD_HORSE_RANGE_LOOPS.length; i++) {
      const def = WILD_HORSE_RANGE_LOOPS[i];
      const route = this._buildLoop(`wild_horse_${i}`, def.pts, def.label);
      const progress = r();
      sampleRouteAt(route, progress, this._sampleOut);
      const headCount = 3 + Math.floor(r() * 3); // 3..5 horses
      const animals = [];
      for (let k = 0; k < headCount; k++) {
        const forcedGender = k === 0 ? 'stallion' : 'mare';
        animals.push(this._allocAnimal(ANIMAL_SPECIES.WILD_HORSE, { gender: forcedGender }));
      }
      this.herds.push({
        id: `herd_${this._nextHerdNum++}`,
        species: ANIMAL_SPECIES.WILD_HORSE,
        name: `Wild Mustang Band (${def.label})`,
        brand: null,
        isWild: true,
        isPlayerHerd: false,
        cowboyGroupId: null,
        route,
        progress,
        direction: r() < 0.5 ? 1 : -1,
        isLoop: true,
        pingPong: false,
        cruiseSpeed: 2.8 + r() * 1.1,
        speed: 2.8,
        mode: 'graze',
        modeTimer: 35 + r() * 75,
        x: this._sampleOut.x,
        z: this._sampleOut.z,
        dirX: this._sampleOut.dirX,
        dirZ: this._sampleOut.dirZ,
        animals
      });
    }
  }

  getHerdById(herdId) {
    if (!herdId) return null;
    for (let i = 0; i < this.herds.length; i++) {
      if (this.herds[i].id === herdId) return this.herds[i];
    }
    return null;
  }

  getHerdForCowboyGroup(groupId) {
    if (groupId == null) return null;
    for (let i = 0; i < this.herds.length; i++) {
      if (this.herds[i].cowboyGroupId === groupId) return this.herds[i];
    }
    return null;
  }

  getPlayerHerd() {
    return this.playerHerdId ? this.getHerdById(this.playerHerdId) : null;
  }

  getLivingAnimals(herd) {
    if (!herd) return [];
    return herd.animals.filter((a) => !a.dead);
  }

  getPlayerHerdCount() {
    const h = this.getPlayerHerd();
    if (!h) return 0;
    let count = 0;
    for (let i = 0; i < h.animals.length; i++) {
      if (!h.animals[i].dead) count++;
    }
    return count;
  }

  /**
   * Ensures the player owns a persistent macro Longhorn cattle herd entity.
   */
  ensurePlayerHerd(x, z) {
    let h = this.getPlayerHerd();
    if (h) return h;
    const [sx, sz] = nudgeToDryLand(x, z, this.macroWorld, { allowBridges: true });
    h = {
      id: 'player_herd',
      species: ANIMAL_SPECIES.LONGHORN,
      name: 'Your Cattle Herd',
      brand: 'player',
      isWild: false,
      isPlayerHerd: true,
      cowboyGroupId: PLAYER_CREW_GROUP_ID,
      route: null,
      progress: 0,
      direction: 1,
      isLoop: false,
      pingPong: false,
      cruiseSpeed: 2.4,
      speed: 0,
      mode: 'player_driven',
      modeTimer: 0,
      x: sx,
      z: sz,
      dirX: -1,
      dirZ: 0,
      animals: []
    };
    this.playerHerdId = h.id;
    this.herds.push(h);
    return h;
  }

  /**
   * Adds an existing animal record (e.g., freshly branded wild Longhorn) into the player's herd
   * and removes it from its previous herd (preserving finite world counts!).
   */
  transferAnimalToPlayerHerd(animalRec, fromHerdId, worldX, worldZ) {
    if (!animalRec || animalRec.species !== ANIMAL_SPECIES.LONGHORN) return false;
    const playerHerd = this.ensurePlayerHerd(worldX, worldZ);
    if (fromHerdId && fromHerdId !== playerHerd.id) {
      const src = this.getHerdById(fromHerdId);
      if (src) {
        const idx = src.animals.indexOf(animalRec);
        if (idx !== -1) src.animals.splice(idx, 1);
      }
    }
    animalRec.brand = 'player';
    if (!playerHerd.animals.includes(animalRec)) {
      playerHerd.animals.push(animalRec);
    }
    if (playerHerd.animals.length === 1) {
      playerHerd.x = worldX;
      playerHerd.z = worldZ;
    }
    return true;
  }

  /**
   * Pulls cattle from a ranch's stock or creates contract stock (within world cattle cap)
   * for a Cattle Drive contract out of Broken Spur Ranch or Prairie Crossing.
   */
  assembleContractHerd(originX, originZ, count = 7, brand = 'player') {
    const playerHerd = this.ensurePlayerHerd(originX, originZ);
    playerHerd.x = originX;
    playerHerd.z = originZ;
    const added = [];
    for (let i = 0; i < count; i++) {
      const forcedGender = i === 0 ? 'bull' : (i <= 3 ? 'cow' : null);
      const rec = this._allocAnimal(ANIMAL_SPECIES.LONGHORN, { gender: forcedGender, brand });
      playerHerd.animals.push(rec);
      added.push(rec);
    }
    return { herd: playerHerd, added };
  }

  /**
   * Removes an animal permanently from its macro herd (e.g., wild horse tamed into stableSystem).
   */
  removeAnimalFromHerd(herdId, animalId) {
    const h = this.getHerdById(herdId);
    if (!h) return null;
    const idx = h.animals.findIndex((a) => a.id === animalId);
    if (idx === -1) return null;
    const [removed] = h.animals.splice(idx, 1);
    return removed;
  }

  /**
   * Generates a dedicated wide open-plains cattle drive route between two settlements (for NPCs or guide markers).
   */
  createNpcCattleDriveRoute(fromId, toId) {
    const a = this.macroWorld.settlements.find((s) => s.id === fromId);
    const b = this.macroWorld.settlements.find((s) => s.id === toId);
    if (!a || !b) return null;
    return generatePlainsCattleRoute(
      `drive_${fromId}_to_${toId}`,
      [a.x, a.z],
      [b.x, b.z],
      this.macroWorld,
      { lateralOffset: 580, isLoop: false, pingPong: false, label: `${a.name} → ${b.name} Plains Drive` }
    );
  }

  // =========================================================================
  // HIRING COWBOYS ANYWHERE, TOUGHNESS COMPLAINTS & CREW ORDERS
  // =========================================================================

  /**
   * Evaluates whether ANY frontier NPC (in town OR out on the trail!) can be hired as a cowboy.
   * Rule: Must not already hold a fixed shop/official job or belong to a gang/caravan/cowboy crew.
   */
  canHireNpcAsCowboy(npcId, survivalState = null) {
    if (!this.npcSim || npcId == null || npcId < 0) {
      return { ok: false, reason: 'No hand available.' };
    }
    const reg = this.npcSim.registry;
    if (reg.health[npcId] <= 0 || reg.state[npcId] === NPC_STATE.DORMANT) {
      return { ok: false, reason: 'Unavailable.' };
    }
    if (this.hiredCowboyIds.includes(npcId)) {
      return { ok: false, reason: 'Already riding in your outfit.' };
    }
    if (this.hiredCowboyIds.length >= 5) {
      return { ok: false, reason: 'Your cattle crew is full (max 5 hired cowboys).' };
    }
    if (reg.faction[npcId] !== NPC_FACTION.COLONIAL) {
      return { ok: false, reason: 'Not looking for cattle-drive hire.' };
    }
    const role = reg.role[npcId];
    if (role === NPC_ROLE.MARSHAL || role === NPC_ROLE.OUTLAW || role === NPC_ROLE.NATIVE_SCOUT) {
      return { ok: false, reason: 'Already bound to another calling.' };
    }
    // Check if NPC belongs to an active roaming group (caravan, gang, rival cattle drive, posse)
    const gid = reg.groupId[npcId];
    if (gid !== -1) {
      return { ok: false, reason: 'Already signed on with a group on the trail.' };
    }
    const prof = this.npcSim.social?.profiles?.get(npcId);
    if (prof && UNHIRABLE_JOBS.has(prof.job)) {
      return { ok: false, reason: `Tied down with work as a ${prof.jobLabel || prof.job}.` };
    }

    const prestige = survivalState?.droverPrestige ?? 10;
    const nerve = reg.nerve[npcId] || 50;
    const combat = reg.combat[npcId] || 40;
    const skillFactor = (nerve + combat) / 140; // ~0.5 .. 1.3
    const prestigeDiscount = Math.min(0.32, Math.max(0, (prestige - 10) * 0.006));
    const baseWage = role === NPC_ROLE.COWBOY ? 16 : 13;
    const wage = Math.max(8, Math.round(baseWage * (0.85 + skillFactor * 0.45) * (1 - prestigeDiscount)));

    let prestigeTone = 'neutral';
    if (prestige >= 55) prestigeTone = 'respected';
    else if (prestige < 15) prestigeTone = 'greenhorn';

    return {
      ok: true,
      wage,
      nerve,
      combat,
      prestigeTone,
      name: prof?.fullName || `Hand #${npcId}`,
      jobLabel: (prof && NPC_JOB_META[prof.job]?.label) || 'Frontier Hand'
    };
  }

  hireCowboy(npcId, survivalState) {
    const check = this.canHireNpcAsCowboy(npcId, survivalState);
    if (!check.ok) return { ok: false, message: check.reason };
    if (survivalState && survivalState.cash < check.wage) {
      return { ok: false, message: `Need $${check.wage} cash to hire ${check.name}.` };
    }
    if (survivalState) {
      survivalState.cash -= check.wage;
    }
    this.npcSim.releaseNpcForPlayerCrew(npcId, PLAYER_CREW_GROUP_ID);
    this.hiredCowboyIds.push(npcId);
    this._overloadDuration.set(npcId, 0);
    this.npcSim._logEvent(
      'passing',
      `${check.name} signed on as a hired cowboy for $${check.wage}.`,
      this.getPlayerHerd()?.x || 0,
      this.getPlayerHerd()?.z || 0
    );
    return { ok: true, wage: check.wage, name: check.name, prestigeTone: check.prestigeTone };
  }

  dismissCowboy(npcId, x = 0, z = 0) {
    const idx = this.hiredCowboyIds.indexOf(npcId);
    if (idx === -1) return false;
    this.hiredCowboyIds.splice(idx, 1);
    this.cowboyOrders.delete(npcId);
    this._overloadDuration.delete(npcId);
    this.npcSim?.returnNpcFromPlayerCrew(npcId, x, z);
    return true;
  }

  setCrewOrder(order) {
    this.crewOrder = order;
    // Clear expired/overridden individual orders when issuing a whole-crew call
    this.cowboyOrders.clear();
  }

  setIndividualCowboyOrder(npcId, { order, targetAnimalId = null, targetX = null, targetZ = null, label = '' }) {
    if (!this.hiredCowboyIds.includes(npcId)) return false;
    this.cowboyOrders.set(npcId, {
      order,
      targetAnimalId,
      targetX,
      targetZ,
      label,
      issuedAt: performance.now()
    });
    return true;
  }

  clearIndividualCowboyOrder(npcId) {
    this.cowboyOrders.delete(npcId);
  }

  /**
   * Computes safe herd carrying capacity for the Trail Boss + hired cowboys, and returns
   * toughness-scaled (`nerve`) complaints when the player overloads the crew with too many head!
   */
  evaluateCrewWorkload(survivalState, activeCattleCount, dt, playerX = 0, playerZ = 0) {
    const reg = this.npcSim?.registry;
    let capacity = 4.5; // Player alone can cleanly herd ~4-5 head
    for (let i = 0; i < this.hiredCowboyIds.length; i++) {
      const id = this.hiredCowboyIds[i];
      if (!reg || reg.health[id] <= 0) continue;
      const nerve = reg.nerve[id] || 50;
      const combat = reg.combat[id] || 40;
      capacity += 3.6 + (nerve / 100) * 1.4 + (combat / 100) * 0.6; // ~4.2 .. 5.6 head per hand
    }

    const ratio = capacity > 0 ? activeCattleCount / capacity : 0;
    const overloaded = activeCattleCount > Math.ceil(capacity);
    let complaint = null;
    const prestige = survivalState?.droverPrestige ?? 10;
    const simDays = this.npcSim?.simDays ?? 1;

    for (let i = this.hiredCowboyIds.length - 1; i >= 0; i--) {
      const id = this.hiredCowboyIds[i];
      if (!reg || reg.health[id] <= 0) {
        this.hiredCowboyIds.splice(i, 1);
        continue;
      }
      const prevDur = this._overloadDuration.get(id) || 0;
      if (!overloaded) {
        this._overloadDuration.set(id, Math.max(0, prevDur - dt * 1.6));
        continue;
      }

      const nerve = reg.nerve[id] || 50;
      // Tough cowboys tolerate heavier loads before grumbling; green hands complain right away!
      const toleranceRatio = 1.04 + (nerve / 100) * 0.36;
      if (ratio < toleranceRatio) continue;

      const nextDur = prevDur + dt;
      this._overloadDuration.set(id, nextDur);

      const lastDay = this._lastComplaintTime.get(id) || 0;
      const cooldownDays = 0.035; // ~25 real seconds between complaints per hand
      const prof = this.npcSim.social?.profiles?.get(id);
      const name = prof?.fullName || `Hand #${id}`;

      if (!complaint && nextDur > 14 && (simDays - lastDay) > cooldownDays) {
        this._lastComplaintTime.set(id, simDays);
        // If grossly overloaded for >95s, low-nerve + low-prestige hand may finally quit!
        const quitThreshold = 90 + nerve * 1.1 + prestige * 1.2;
        if (nextDur > quitThreshold && ratio > 1.45 && prestige < 45) {
          this.dismissCowboy(id, playerX, playerZ);
          complaint = {
            npcId: id,
            name,
            severity: 'quit',
            quit: true,
            text: `${name}: "Too many wild horns for this pay, greenhorn — I'm riding back to town!"`
          };
        } else if (prestige >= 55) {
          complaint = {
            npcId: id,
            name,
            severity: 'respectful_warn',
            quit: false,
            text: `${name}: "Boss, ${activeCattleCount} head is stretching us thin (safe: ~${Math.floor(capacity)}). We'll hold 'em best we can, but watch the strays!"`
          };
        } else if (nerve < 48) {
          complaint = {
            npcId: id,
            name,
            severity: 'grumble',
            quit: false,
            text: `${name}: "This herd's way too big for ${this.hiredCowboyIds.length + 1} riders! We're gonna lose half these beeves!"`
          };
        } else {
          complaint = {
            npcId: id,
            name,
            severity: 'warn',
            quit: false,
            text: `${name}: "Herd's running heavy (${activeCattleCount} head). Hire another hand or expect strays breaking off."`
          };
        }
      }
    }

    return {
      overloaded,
      capacity: Math.round(capacity),
      headCount: activeCattleCount,
      ratio,
      strayRisk: overloaded ? Math.min(1, (ratio - 1) * 1.35) : 0,
      complaint
    };
  }

  getNearbyStockyard(x, z) {
    for (let i = 0; i < STOCKYARD_SETTLEMENTS.length; i++) {
      const sy = STOCKYARD_SETTLEMENTS[i];
      const d = Math.hypot(x - sy.x, z - sy.z);
      if (d <= sy.radius) return { ...sy, dist: d };
    }
    return null;
  }

  /**
   * Sells all living cattle currently in the player's herd near a stockyard settlement.
   */
  sellPlayerHerdAt(settlementId, survivalState, nearbyCountOverride = null) {
    const sy = STOCKYARD_SETTLEMENTS.find((s) => s.id === settlementId);
    const herd = this.getPlayerHerd();
    if (!sy || !herd) return { ok: false, message: 'No herd ready to sell here.' };
    const living = herd.animals.filter((a) => !a.dead);
    if (living.length === 0) return { ok: false, message: 'No live cattle in your herd.' };

    const sellCount = nearbyCountOverride != null ? Math.min(living.length, nearbyCountOverride) : living.length;
    if (sellCount <= 0) return { ok: false, message: 'Drive your cattle closer to the stockyard pens first!' };

    let totalPay = 0;
    const soldIds = new Set();
    for (let i = 0; i < sellCount; i++) {
      const a = living[i];
      totalPay += Math.round((a.marketPrice || 24) * sy.priceMult);
      soldIds.add(a.id);
    }
    herd.animals = herd.animals.filter((a) => !soldIds.has(a.id));

    if (survivalState) {
      survivalState.cash += totalPay;
      survivalState.headDeliveredTotal = (survivalState.headDeliveredTotal || 0) + sellCount;
      survivalState.droverPrestige = Math.min(100, (survivalState.droverPrestige || 10) + Math.min(18, sellCount * 2));
    }

    this.npcSim?._logEvent(
      'trade',
      `Sold ${sellCount} branded Longhorns at ${sy.name} for $${totalPay}.`,
      sy.x,
      sy.z,
      { originSettlementId: sy.id }
    );

    return { ok: true, count: sellCount, payout: totalPay, stockyardName: sy.name, soldIds };
  }

  // =========================================================================
  // MACRO TICK & ORGANIC BREEDING
  // =========================================================================

  _countWorldSpecies(species) {
    let total = 0;
    for (let i = 0; i < this.herds.length; i++) {
      if (this.herds[i].species !== species) continue;
      const arr = this.herds[i].animals;
      for (let k = 0; k < arr.length; k++) {
        if (!arr[k].dead) total++;
      }
    }
    return total;
  }

  _tickBreeding() {
    for (let i = 0; i < this.herds.length; i++) {
      const h = this.herds[i];
      const living = h.animals.filter((a) => !a.dead);
      if (living.length < 2 || living.length >= 14) continue;

      const cap = WORLD_CAPS[h.species] || 80;
      if (this._countWorldSpecies(h.species) >= cap) continue;

      // Grow any existing calves gradually toward adult size
      for (let k = 0; k < living.length; k++) {
        if (living[k].scale < 0.88) {
          living[k].scale = Math.min(0.98, living[k].scale + 0.14);
        }
      }

      // Check for at least one fertile male AND one fertile female in this herd!
      const hasMale = living.some((a) => a.gender === 'bull' || a.gender === 'stallion');
      const hasFemale = living.some((a) => a.gender === 'cow' || a.gender === 'mare');
      if (hasMale && hasFemale && this.rng() < 0.24) {
        const calf = this._allocAnimal(h.species, {
          brand: h.brand || null,
          isCalf: true
        });
        h.animals.push(calf);
      }
    }
  }

  update(realDt, lightingCycleSpeed = 1.0) {
    const simSpeedMult = this.npcSim?.simSpeedMult || 1;
    const baseSpeed = simSpeedMult > 1 ? Math.max(1.0, lightingCycleSpeed) : Math.max(0, lightingCycleSpeed);
    const effMult = baseSpeed * simSpeedMult;
    if (effMult <= 0) return;

    this._accumRealDt += realDt;
    if (this._accumRealDt < this._simTickInterval) return;

    const stepRealDt = Math.min(this._accumRealDt, 1.5);
    this._accumRealDt = 0;

    const simSeconds = stepRealDt * effMult;
    const simDays = this.npcSim?.simDays ?? 1.0;
    const simHour = (simDays % 1) * 24;
    const isNight = simHour >= 20.5 || simHour < 5.5;

    // Periodic organic male+female breeding across all finite herds
    if (simDays >= this._nextBreedingCheckDay) {
      this._nextBreedingCheckDay = simDays + 1.25;
      this._tickBreeding();
    }

    for (let i = 0; i < this.herds.length; i++) {
      const h = this.herds[i];
      if (h.isPlayerHerd) continue; // Player herd center is driven by hydrated cattle!

      // 1. Cowboy-owned cattle herds stay 1-to-1 synced with their NpcWorldSimulation GROUP_KIND.COWBOYS group!
      if (h.cowboyGroupId != null && this.npcSim) {
        const grp = this.npcSim.groups.find((g) => g.id === h.cowboyGroupId);
        if (grp) {
          h.x = grp.x;
          h.z = grp.z;
          h.dirX = grp.dirX;
          h.dirZ = grp.dirZ;
          h.progress = grp.progress;
          h.direction = grp.direction;
          h.mode = grp.mode === 'camp' ? 'camp' : grp.mode === 'grazing' ? 'graze' : 'move';
          h.speed = grp.speed || 0;
          continue;
        } else {
          // Cowboys wiped out — herd goes feral/wild!
          h.cowboyGroupId = null;
          h.isWild = true;
        }
      }

      // 2. Wild herds (Buffalo, Wild Longhorns, Wild Horses) alternate between calm grazing & gradual migration
      if (!h.route) continue;
      if (isNight) {
        h.mode = 'camp';
        h.speed = 0;
        continue;
      }

      h.modeTimer -= simSeconds;
      if (h.modeTimer <= 0) {
        if (h.mode === 'graze' || h.mode === 'camp') {
          h.mode = 'move';
          h.modeTimer = 65 + this.rng() * 95;
          h.speed = h.cruiseSpeed;
        } else {
          h.mode = 'graze';
          h.modeTimer = 45 + this.rng() * 85;
          h.speed = 0;
        }
      }

      if (h.mode === 'move' && h.speed > 0.01) {
        const deltaProg = (h.speed * simSeconds) / h.route.totalLen;
        h.progress += deltaProg * h.direction;
        if (h.progress >= 1.0) {
          if (h.isLoop) h.progress -= 1.0;
          else { h.progress = 1.0; h.direction = -1; }
        } else if (h.progress <= 0.0) {
          if (h.isLoop) h.progress += 1.0;
          else { h.progress = 0.0; h.direction = 1; }
        }
        sampleRouteAt(h.route, h.progress, this._sampleOut);
        h.x = this._sampleOut.x;
        h.z = this._sampleOut.z;
        h.dirX = this._sampleOut.dirX * h.direction;
        h.dirZ = this._sampleOut.dirZ * h.direction;
      }
    }
  }

  getHerdsNear(x, z, radius = 180) {
    const rSq = radius * radius;
    const out = [];
    for (let i = 0; i < this.herds.length; i++) {
      const h = this.herds[i];
      const dx = h.x - x;
      const dz = h.z - z;
      if (dx * dx + dz * dz <= rSq) out.push(h);
    }
    return out;
  }

  getSummary() {
    let buffalo = 0;
    let wildCattle = 0;
    let brandedCattle = 0;
    let wildHorses = 0;
    for (let i = 0; i < this.herds.length; i++) {
      const h = this.herds[i];
      let live = 0;
      for (let k = 0; k < h.animals.length; k++) if (!h.animals[k].dead) live++;
      if (h.species === ANIMAL_SPECIES.BUFFALO) buffalo += live;
      else if (h.species === ANIMAL_SPECIES.WILD_HORSE) wildHorses += live;
      else if (h.brand) brandedCattle += live;
      else wildCattle += live;
    }
    return {
      buffalo,
      wildCattle,
      brandedCattle,
      wildHorses,
      playerHerdCount: this.getPlayerHerdCount(),
      hiredCowboys: this.hiredCowboyIds.length
    };
  }
}

let _sharedHerdWorldSim = null;

export function createHerdWorldSimulation(opts) {
  _sharedHerdWorldSim = new HerdWorldSimulation(opts);
  return _sharedHerdWorldSim;
}

export function getHerdWorldSimulation() {
  if (!_sharedHerdWorldSim) {
    _sharedHerdWorldSim = new HerdWorldSimulation();
  }
  return _sharedHerdWorldSim;
}
