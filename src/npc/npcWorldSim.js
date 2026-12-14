import { getMacroWorld, getSettlementStagingYard } from '../world/macroWorld.js';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { HORSE_STANDARD_STATS, getBreedStats } from '../character/horseSchema.js';
import {
  NPC_FACTION,
  NPC_POOL_SIZE,
  NPC_ROLE,
  NPC_STATE,
  NpcRegistry,
  createSeededRng
} from './npcRegistry.js';
import { buildFrontierRouteCatalog, nudgeToDryLand, sampleRouteAt } from './npcRoutes.js';
import { NpcSocialGraph } from './npcSocial.js';

export const GROUP_KIND = Object.freeze({
  CARAVAN: 'caravan',
  MERCHANT: 'merchant_convoy',
  NATIVE_PATROL: 'native_patrol',
  COWBOYS: 'cowboys',
  MINER: 'miner',
  MARSHAL: 'marshal_posse',
  OUTLAW: 'outlaw_band'
});

export const GROUP_KIND_META = Object.freeze({
  [GROUP_KIND.CARAVAN]:       { label: 'Settler Caravan', color: '#f7d06b', icon: 'wagon' },
  [GROUP_KIND.MERCHANT]:      { label: 'Merchant Freight', color: '#7be0a5', icon: 'wagon' },
  [GROUP_KIND.NATIVE_PATROL]: { label: 'Native Patrol',   color: '#4de3bd', icon: 'triangle' },
  [GROUP_KIND.COWBOYS]:       { label: 'Cowboy Herd',     color: '#d99652', icon: 'diamond' },
  [GROUP_KIND.MINER]:         { label: 'Lone Miner',      color: '#9ec8f5', icon: 'dot' },
  [GROUP_KIND.MARSHAL]:       { label: 'Marshal Posse',   color: '#6ea8ff', icon: 'star' },
  [GROUP_KIND.OUTLAW]:        { label: 'Outlaw Band',     color: '#f25c54', icon: 'cross' }
});

function formatClockHours(h) {
  const norm = ((h % 24) + 24) % 24;
  const hh = String(Math.floor(norm)).padStart(2, '0');
  const mm = String(Math.floor((norm % 1) * 60)).padStart(2, '0');
  return `${hh}:${mm}`;
}

const MAX_CHRONICLE_EVENTS = 48;

export class NpcWorldSimulation {
  constructor({ poolSize = NPC_POOL_SIZE, seed = 186542 } = {}) {
    this.macroWorld = getMacroWorld();
    this.registry = new NpcRegistry(poolSize, seed);
    this.routes = buildFrontierRouteCatalog(this.macroWorld);
    this.rng = createSeededRng(seed ^ 0x9e3779b9);

    this.groups = [];
    this._nextGroupId = 1;
    this._townCaravanCooldowns = new Map(); // Map<settlementId, simDay> so towns never drain back-to-back

    // Regional word-of-mouth rumors (can draw nearby outlaws or marshals without global omniscience!)
    this.rumors = [];

    // Ring buffer of readable frontier chronicle events (overview feed for Topo Map)
    this.events = [];

    // Physically carried regional news & witness report propagation!
    // News originates locally and travels town-to-town via caravans, travelers & marshal posses.
    this.settlementNews = new Map(); // Map<settlementId, Array<event>>
    this.groupNews = new Map();      // Map<groupId, Array<event>>
    this.npcMemory = null;
    this.herdSim = null;
    this._nextEventId = 1;

    // World clock tracking
    this.simDays = 1.0 + (WORLD_CONFIG.initialTimeHours || 7.75) / 24.0;
    this._accumRealDt = 0;
    this._simTickInterval = 0.16; // Smooth ~6 Hz off-screen update (<0.05 ms CPU cost!)
    this.simSpeedMult = 1;        // User-adjustable on Topo Map (1x / 10x / 50x / 150x) to observe migration!
    this._lastExternalUpdateMs = 0;
    this._nextShipArrivalDay = this.simDays + 1.15;
    this._nextMigrationCheckDay = this.simDays + 0.08;
    this.totalShipsArrived = 0;
    this.totalMigrationsCompleted = 0;
    this.totalEncounters = 0;

    // Scratch sample object (zero GC per tick)
    this._sampleOut = { x: 0, z: 0, dirX: 1, dirZ: 0 };

    this._seedInitialPopulation();
    // Persistent 1865 names, jobs, personalities & bilateral relationships (married, partners, friends, siblings, rivals!)
    this.social = new NpcSocialGraph(this.registry, this.macroWorld, (seed ^ 0x51a9) >>> 0);
    this._seedInitialRoamingLife();
  }

  _formatSimTime() {
    const dayNum = Math.floor(this.simDays);
    const frac = this.simDays - dayNum;
    const totalMins = Math.floor(frac * 24 * 60);
    const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    return { day: dayNum, clock: `${hh}:${mm}` };
  }

  bindHerdSimulation(herdSim) {
    this.herdSim = herdSim || null;
  }

  bindStableSystem(stableSystem) {
    this.stableSystem = stableSystem || null;
    if (!this.stableSystem) return;
    // Retroactively rent real finite wagons for initial starter caravans/merchants!
    for (let i = 0; i < this.groups.length; i++) {
      const g = this.groups[i];
      if ((g.kind === GROUP_KIND.CARAVAN || g.kind === GROUP_KIND.MERCHANT) && g.hasRentedWagon === undefined) {
        const pref = g.kind === GROUP_KIND.MERCHANT
          ? ['buckboard', 'prairie_schooner']
          : ['prairie_schooner', 'buckboard'];
        const rec = this.stableSystem.checkoutNpcWagon(g.fromId, g.id, pref);
        g.hasRentedWagon = Boolean(rec);
        g.rentedWagonType = rec ? rec.typeId : null;
      }
    }
  }

  /**
   * Removes an eligible NPC from their settlement pool (if settled) so they can ride as
   * part of the player's hired cowboy crew without town routines reclaiming them.
   */
  releaseNpcForPlayerCrew(npcId, crewGroupId = -99) {
    if (npcId == null || npcId < 0 || npcId >= this.registry.poolSize) return false;
    // Remove from any settlement pool
    for (const pool of this.registry.settlementPools.values()) {
      const idx = pool.indexOf(npcId);
      if (idx !== -1) {
        pool.splice(idx, 1);
        break;
      }
    }
    this.registry.role[npcId] = NPC_ROLE.COWBOY;
    this.registry.state[npcId] = NPC_STATE.ROAMING;
    this.registry.locationIdx[npcId] = -1;
    this.registry.groupId[npcId] = crewGroupId;
    return true;
  }

  returnNpcFromPlayerCrew(npcId, x = 0, z = 0) {
    if (npcId == null || npcId < 0 || npcId >= this.registry.poolSize) return false;
    const near = this._nearestSettlement(x, z);
    const loc = near ? this.routes.byId.get(near.id) : this.routes.byId.get('broken_spur_ranch');
    if (loc) {
      this.registry.settleIntoLocation(npcId, null, loc.id, loc.locIndex);
      return true;
    }
    return false;
  }

  bindMemoryStore(npcMemory) {
    this.npcMemory = npcMemory || null;
    if (this.npcMemory) {
      this.npcMemory.onReportRecorded = (report) => {
        if (!report) return;
        // Only log immediate town rumor if the crime was witnessed inside a settlement!
        // Wilderness witnesses carry their report silently until they physically reach a town.
        if (!report.originSettlementId) return;
        const msg = `Wanted word in ${report.locationName}: ${report.crimeLabel} by ${report.description}.`;
        this._logEvent('rumor', msg, report.x, report.z, {
          originSettlementId: report.originSettlementId,
          reportId: report.id
        });
      };
    }
  }

  _nearestSettlement(x, z) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.macroWorld.settlements.length; i++) {
      const s = this.macroWorld.settlements[i];
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best ? { id: best.id, name: best.name, dist: bestDist, settlement: best } : null;
  }

  _pushNewsToBuffer(map, key, ev, maxLen = 14) {
    if (!key || !ev || ev.kind === 'system') return false;
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    if (arr.some((item) => item.id === ev.id || item.text === ev.text)) return false;
    arr.unshift(ev);
    if (arr.length > maxLen) arr.length = maxLen;
    return true;
  }

  getKnownEventsForSettlement(settlementId) {
    if (!settlementId) return [];
    return this.settlementNews.get(settlementId) || [];
  }

  getKnownEventsForGroup(groupId) {
    if (groupId == null || groupId < 0) return [];
    return this.groupNews.get(groupId) || [];
  }

  _loadGroupNewsFromSettlement(group, settlementId) {
    if (!group || !settlementId || group.kind === GROUP_KIND.OUTLAW) return;
    if (!group.carriedReportIds) group.carriedReportIds = new Set();
    const localNews = this.settlementNews.get(settlementId);
    if (localNews && localNews.length > 0) {
      const limit = Math.min(6, localNews.length);
      for (let i = 0; i < limit; i++) {
        this._pushNewsToBuffer(this.groupNews, group.id, localNews[i], 10);
      }
    }
    if (this.npcMemory) {
      const knownReps = this.npcMemory.getReportsKnownAt({ settlementId, simDays: this.simDays });
      for (let i = 0; i < knownReps.length; i++) {
        group.carriedReportIds.add(knownReps[i].id);
        this.npcMemory.spreadReportToGroup(knownReps[i].id, group.id);
      }
    }
  }

  _deliverGroupNewsToSettlement(group, settlementId, settlementName = null) {
    if (!group || !settlementId || group.kind === GROUP_KIND.OUTLAW) return;
    const carried = this.groupNews.get(group.id);
    if (carried && carried.length > 0) {
      for (let i = 0; i < carried.length; i++) {
        this._pushNewsToBuffer(this.settlementNews, settlementId, carried[i], 16);
      }
    }
    if (this.npcMemory) {
      const destLoc = this.routes.byId.get(settlementId);
      const destName = settlementName || destLoc?.name || settlementId;

      // 1. Deliver physically carried witness reports (including wilderness holdups!)
      if (group.carriedReportIds && group.carriedReportIds.size > 0) {
        for (const repId of group.carriedReportIds) {
          const newlyReached = this.npcMemory.spreadReportToSettlement(repId, settlementId, destName);
          if (newlyReached) {
            const rep = this.npcMemory.getReportById(repId);
            if (rep && !rep.cleared) {
              this._logEvent(
                'rumor',
                `${group.name} brought word to ${destName} of a ${rep.crimeLabel} in ${rep.locationName} (${rep.description}).`,
                destLoc?.x ?? group.x,
                destLoc?.z ?? group.z,
                { originSettlementId: settlementId, reportId: rep.id }
              );
            }
          }
        }
      }

      // 2. Cross-reference neutral trail sightings (e.g., passing a rider leading extra horses!)
      //    against unsolved missing-stock thefts in this town!
      if (group.carriedSightings && group.carriedSightings.length > 0) {
        for (let si = group.carriedSightings.length - 1; si >= 0; si--) {
          const sighting = group.carriedSightings[si];
          const matchedRep = this.npcMemory.matchTrailSightingAtSettlement(
            settlementId,
            destName,
            sighting,
            this.simDays
          );
          if (matchedRep) {
            group.carriedSightings.splice(si, 1);
            const isWagonMatch = matchedRep.crime === 'wagon_theft_suspicion';
            const sightMsg = isWagonMatch
              ? `${group.name} arrived in ${destName} mentioning a driver hauling a ${sighting.wagonName || 'wagon'} (${matchedRep.description}) — locals now suspect wagon theft!`
              : `${group.name} arrived in ${destName} mentioning a rider with ${sighting.extraHorseCount} extra horse(s) (${matchedRep.description}) — locals now suspect horse theft!`;
            this._logEvent(
              'rumor',
              sightMsg,
              destLoc?.x ?? group.x,
              destLoc?.z ?? group.z,
              { originSettlementId: settlementId, reportId: matchedRep.id }
            );
          } else if (this.simDays - (sighting.simDay || 0) > 3.5) {
            group.carriedSightings.splice(si, 1);
          }
        }
      }
    }
  }

  _exchangeNewsBetweenGroups(a, b) {
    if (!a || !b) return;
    if (a.kind === GROUP_KIND.OUTLAW || b.kind === GROUP_KIND.OUTLAW) return;
    if (!a.carriedReportIds) a.carriedReportIds = new Set();
    if (!b.carriedReportIds) b.carriedReportIds = new Set();

    const newsA = this.groupNews.get(a.id) || [];
    const newsB = this.groupNews.get(b.id) || [];
    for (let i = 0; i < Math.min(5, newsA.length); i++) {
      this._pushNewsToBuffer(this.groupNews, b.id, newsA[i], 10);
    }
    for (let i = 0; i < Math.min(5, newsB.length); i++) {
      this._pushNewsToBuffer(this.groupNews, a.id, newsB[i], 10);
    }
    for (const repId of a.carriedReportIds) {
      b.carriedReportIds.add(repId);
      this.npcMemory?.spreadReportToGroup(repId, b.id);
    }
    for (const repId of b.carriedReportIds) {
      a.carriedReportIds.add(repId);
      this.npcMemory?.spreadReportToGroup(repId, a.id);
    }
  }

  _checkGroupTownNewsExchange(g) {
    if (!g || g.kind === GROUP_KIND.OUTLAW) return;
    const near = this._nearestSettlement(g.x, g.z);
    if (!near || near.dist > 320) {
      g._lastVisitedTownId = null;
      return;
    }
    if (g._lastVisitedTownId === near.id) return;
    g._lastVisitedTownId = near.id;
    this._deliverGroupNewsToSettlement(g, near.id, near.name);
    this._loadGroupNewsFromSettlement(g, near.id);
  }

  _logEvent(kind, text, x = 0, z = 0, opts = {}) {
    const { day, clock } = this._formatSimTime();
    const ev = {
      id: this._nextEventId++,
      day,
      clock,
      simDay: this.simDays,
      kind,
      text,
      x,
      z,
      reportId: opts.reportId || null
    };
    this.events.unshift(ev);
    if (this.events.length > MAX_CHRONICLE_EVENTS) {
      this.events.length = MAX_CHRONICLE_EVENTS;
    }

    if (kind !== 'system') {
      let originTownId = opts.originSettlementId || null;
      if (!originTownId) {
        const near = this._nearestSettlement(x, z);
        if (near && near.dist <= 650) {
          originTownId = near.id;
        }
      }
      if (originTownId) {
        this._pushNewsToBuffer(this.settlementNews, originTownId, ev, 16);
      }
      if (opts.originGroupId != null && opts.originGroupId >= 0) {
        this._pushNewsToBuffer(this.groupNews, opts.originGroupId, ev, 10);
      }
    }
  }

  _nearestPlaceName(x, z) {
    let bestName = 'the Frontier';
    let bestDist = Infinity;
    for (let i = 0; i < this.macroWorld.settlements.length; i++) {
      const s = this.macroWorld.settlements[i];
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < bestDist) {
        bestDist = d;
        bestName = s.name;
      }
    }
    for (let i = 0; i < this.macroWorld.nativeSettlements.length; i++) {
      const ns = this.macroWorld.nativeSettlements[i];
      const d = Math.hypot(x - ns.x, z - ns.z);
      if (d < bestDist) {
        bestDist = d;
        bestName = ns.name;
      }
    }
    return bestName;
  }

  _seedInitialPopulation() {
    const r = this.rng;
    const settlements = this.macroWorld.settlements;
    const natives = this.macroWorld.nativeSettlements;

    // 1. Populate all 20 Colonial Settlements (dense East, sparser West — true 1865 westward gradient!)
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      const baseTarget =
        s.tier === 'port_city' ? 42 :
        s.tier === 'railhead_town' ? 20 :
        s.tier === 'frontier_settlement' ? 12 : 7;

      this.registry.registerLocationPool(s.id);
      for (let k = 0; k < baseTarget; k++) {
        const roll = r();
        let role = NPC_ROLE.SETTLER;
        if (roll < 0.14) role = NPC_ROLE.MERCHANT;
        else if (roll < 0.28) role = NPC_ROLE.ESCORT;
        else if (roll < 0.36 && (s.tier === 'port_city' || s.tier === 'railhead_town')) role = NPC_ROLE.MARSHAL;
        else if (roll < 0.48 && s.x < -3000) role = NPC_ROLE.COWBOY;
        else if (roll < 0.58 && s.x < -14000) role = NPC_ROLE.MINER;
        this.registry.spawnIntoLocation(s.id, i, role, NPC_FACTION.COLONIAL);
      }
    }

    // 2. Populate all 6 Native American Villages
    const nativeOffset = settlements.length;
    for (let i = 0; i < natives.length; i++) {
      const ns = natives[i];
      const faction = i < 2 ? NPC_FACTION.NATIVE_NORTH : i < 4 ? NPC_FACTION.NATIVE_PLAINS : NPC_FACTION.NATIVE_CANYON;
      this.registry.registerLocationPool(ns.id);
      for (let k = 0; k < 12; k++) {
        this.registry.spawnIntoLocation(ns.id, nativeOffset + i, NPC_ROLE.NATIVE_SCOUT, faction);
      }
    }

    this._logEvent('system', `Frontier census initialized: ${this.registry.poolSize - this.registry.dormantIds.length} residents across 20 towns & 6 tribal villages.`, 215, 0);
  }

  _seedInitialRoamingLife() {
    const r = this.rng;

    // Launch an initial mix of diverse frontier life so the world is immediately alive!
    // 1. 1 Staging Caravan mustering right at Port Merrick's western gate (leader sets morning departure time!),
    //    plus 4 Westward Settler Caravans & 3 Autonomous Merchant Freight Convoys (1 hurried Gold Delivery!)
    const stagingPm = this._tryLaunchCaravanFrom('port_merrick', 0.014, { staging: true, forcedDepartHours: 9.5 });
    if (stagingPm) stagingPm._silentInit = true;

    const starterOrigins = ['port_merrick', 'hollowbrook', 'kingsford', 'clearwater_station'];
    for (const originId of starterOrigins) {
      const g = this._tryLaunchCaravanFrom(originId, 0.08 + r() * 0.55);
      if (g) g._silentInit = true;
    }

    const merchantOrigins = ['port_merrick', 'hollowbrook', 'clearwater_station'];
    for (let mi = 0; mi < merchantOrigins.length; mi++) {
      const mg = this._tryLaunchCaravanFrom(merchantOrigins[mi], 0.15 + r() * 0.55, {
        kind: GROUP_KIND.MERCHANT,
        inHurry: mi === 2 // Gold delivery convoy pushes through the night!
      });
      if (mg) mg._silentInit = true;
    }

    // 2. 4 Native American Patrols roaming tribal territories (mounted trot: ~4.8 - 6.4 m/s)
    for (let i = 0; i < Math.min(4, this.routes.nativePatrolRoutes.length); i++) {
      this._launchLoopGroup(GROUP_KIND.NATIVE_PATROL, this.routes.nativePatrolRoutes[i], {
        fromLocationKey: this.routes.nativePatrolRoutes[i].homeId,
        count: 3 + Math.floor(r() * 3),
        speed: HORSE_STANDARD_STATS.walkSpeed * 1.35 + r() * 1.5,
        progress: r(),
        name: `${this.routes.nativePatrolRoutes[i].tribe} Patrol`
      });
    }

    // 3. 4 Cowboy Cattle Drives across the Open Plains & Borderlands (cattle walk: ~2.1 - 2.9 m/s)
    // Each cowboy group is merged 1-to-1 with a finite macro Longhorn cattle herd in herdWorldSim.js!
    for (let i = 0; i < this.routes.cowboyRoutes.length; i++) {
      const rt = this.routes.cowboyRoutes[i];
      const grp = this._launchWildernessGroup(GROUP_KIND.COWBOYS, rt, {
        role: NPC_ROLE.COWBOY,
        faction: NPC_FACTION.COLONIAL,
        count: 3 + Math.floor(r() * 2),
        speed: HORSE_STANDARD_STATS.walkSpeed * 0.58 + r() * 0.65,
        progress: (0.14 + i * 0.21 + r() * 0.14) % 1,
        name: `Cattle Drive (${rt.label})`
      });
      if (grp) {
        grp.herdId = null;
        grp.brand = i === 0 ? 'broken_spur' : i === 1 ? 'prairie_crossing' : i === 2 ? 'redwater' : 'borderlands';
        grp.grazingPauseTimer = 0;
      }
    }

    // 4. 3 Lone Miners / Prospectors wandering mountain creeks & rims (foot/pack-mule walk: ~2.0 - 2.8 m/s)
    for (let i = 0; i < this.routes.minerRoutes.length; i++) {
      const rt = this.routes.minerRoutes[i];
      this._launchWildernessGroup(GROUP_KIND.MINER, rt, {
        role: NPC_ROLE.MINER,
        faction: NPC_FACTION.COLONIAL,
        count: r() < 0.72 ? 1 : 2,
        speed: 2.0 + r() * 0.8,
        progress: r(),
        name: r() < 0.72 ? 'Lone Prospector' : 'Prospecting Pair'
      });
    }

    // 5. 2 Marshal Posses patrolling eastern/borderland highways (mounted trot: ~5.8 - 7.2 m/s)
    const marshalOrigins = ['port_merrick', 'hollowbrook'];
    for (const orig of marshalOrigins) {
      const outgoing = this.routes.outgoingByLocation.get(orig);
      if (outgoing && outgoing.length > 0) {
        const rt = outgoing[Math.floor(r() * outgoing.length)];
        this._launchLoopGroup(GROUP_KIND.MARSHAL, rt, {
          fromLocationKey: orig,
          count: 2 + Math.floor(r() * 2),
          speed: HORSE_STANDARD_STATS.trotSpeed * 0.86 + r() * 1.3,
          progress: 0.15 + r() * 0.65,
          name: 'Marshal Posse',
          pingPong: true
        });
      }
    }

    // 6. 3 Outlaw Bands roaming badlands, hollows & backroads (mounted trot: ~5.2 - 6.8 m/s)
    for (let i = 0; i < 3; i++) {
      const rt = this.routes.outlawRoutes[i % this.routes.outlawRoutes.length];
      this._launchWildernessGroup(GROUP_KIND.OUTLAW, rt, {
        role: NPC_ROLE.OUTLAW,
        faction: NPC_FACTION.OUTLAW,
        count: 2 + Math.floor(r() * 3),
        speed: HORSE_STANDARD_STATS.trotSpeed * 0.78 + r() * 1.5,
        progress: r(),
        name: `Outlaw Band (${rt.label})`
      });
    }
  }

  _launchWildernessGroup(kind, route, { role, faction, count, speed, progress = 0, name }) {
    const members = [];
    const groupId = this._nextGroupId++;
    for (let k = 0; k < count; k++) {
      if (this.registry.dormantIds.length === 0) break;
      const id = this.registry.dormantIds.pop();
      this.registry.configureNpc(id, role, faction);
      this.registry.state[id] = NPC_STATE.ROAMING;
      this.registry.locationIdx[id] = -1;
      this.registry.groupId[id] = groupId;
      members.push(id);
    }
    if (members.length === 0) return null;
    this.social?.linkGroupBonds(members, { allowSpouse: false });

    sampleRouteAt(route, progress, this._sampleOut);
    const group = {
      id: groupId,
      kind,
      name,
      route,
      progress,
      direction: 1,
      isLoop: route.isLoop !== false && !route.pingPong,
      pingPong: Boolean(route.pingPong),
      speed, // True 1:1 meters/second matching player horse & wagon speeds!
      x: this._sampleOut.x,
      z: this._sampleOut.z,
      dirX: this._sampleOut.dirX,
      dirZ: this._sampleOut.dirZ,
      memberIds: members,
      cargoValue: kind === GROUP_KIND.COWBOYS ? 65 : kind === GROUP_KIND.MINER ? 40 : 25,
      mode: 'patrol', // 'patrol' | 'intercept' | 'retreat'
      interceptTargetId: -1,
      retreatTimer: 0,
      encounterCooldown: 0,
      carriedReportIds: new Set(),
      _lastVisitedTownId: null
    };
    this.groups.push(group);
    return group;
  }

  _launchLoopGroup(kind, route, { fromLocationKey, count, speed, progress = 0, name, pingPong = false }) {
    const pool = this.registry.settlementPools.get(fromLocationKey);
    if (!pool || pool.length < count + 3) return null;

    const groupId = this._nextGroupId++;
    const members = [];
    for (let k = 0; k < count; k++) {
      const id = pool[pool.length - 1];
      this.registry.assignToGroup(id, fromLocationKey, groupId, members);
    }

    sampleRouteAt(route, progress, this._sampleOut);
    const group = {
      id: groupId,
      kind,
      name,
      route,
      progress,
      direction: 1,
      isLoop: !pingPong,
      pingPong,
      speed,
      x: this._sampleOut.x,
      z: this._sampleOut.z,
      dirX: this._sampleOut.dirX,
      dirZ: this._sampleOut.dirZ,
      memberIds: members,
      cargoValue: kind === GROUP_KIND.NATIVE_PATROL ? 28 : 20,
      mode: 'patrol',
      interceptTargetId: -1,
      retreatTimer: 0,
      encounterCooldown: 0,
      carriedReportIds: new Set(),
      _lastVisitedTownId: fromLocationKey || null
    };
    this._loadGroupNewsFromSettlement(group, fromLocationKey);
    this.groups.push(group);
    return group;
  }

  _tryLaunchCaravanFrom(originId, initialProgress = 0, { staging = false, kind = GROUP_KIND.CARAVAN, inHurry = false, forcedDepartHours = null } = {}) {
    const pool = this.registry.settlementPools.get(originId);
    const outgoing = this.routes.outgoingByLocation.get(originId);
    if (!pool || !outgoing || outgoing.length === 0) return null;

    // Keep a healthy baseline population in every town so towns never empty out!
    const originLoc = this.routes.byId.get(originId);
    const minReserve = originLoc?.tier === 'port_city' ? 18 : originLoc?.tier === 'railhead_town' ? 10 : 6;
    if (pool.length <= minReserve + 3) return null;

    const isStaging = Boolean(staging || initialProgress === 0);
    if (isStaging) {
      // Only 1 caravan can muster in a town's staging yard at a time, with a cooldown between departures
      if (this.groups.some((gr) => gr.mode === 'staging' && gr.fromId === originId)) return null;
      const cdUntil = this._townCaravanCooldowns.get(originId) || 0;
      if (forcedDepartHours === null && this.simDays < cdUntil) return null;
    }

    // Strongly bias migration East -> West (classic 1865 westward expansion!), with occasional trade trips east
    const westwardRoutes = outgoing.filter((rt) => rt.westward);
    const chosenRoute =
      westwardRoutes.length > 0 && this.rng() < 0.78
        ? westwardRoutes[Math.floor(this.rng() * westwardRoutes.length)]
        : outgoing[Math.floor(this.rng() * outgoing.length)];

    const isMerchant = kind === GROUP_KIND.MERCHANT;
    const availSurplus = Math.max(0, pool.length - minReserve);
    let targetSize;
    if (isMerchant) {
      targetSize = Math.min(availSurplus, 2 + Math.floor(this.rng() * 2));
    } else {
      // Balanced caravan sizes: usually 4–6, with occasional 7–9 grand wagon trains out of Port Cities
      const largeTrain = originLoc?.tier === 'port_city' && availSurplus >= 7 && this.rng() < 0.25;
      const desired = largeTrain ? (7 + Math.floor(this.rng() * 3)) : (4 + Math.floor(this.rng() * 3));
      targetSize = Math.min(availSurplus, desired);
    }
    // Staging caravans start with just 2 founders waiting in the yard; townsfolk join gradually over time!
    const initialSize = isStaging ? Math.min(2, targetSize) : targetSize;
    const groupId = this._nextGroupId++;
    const members = [];

    // Pull real integer IDs out of the origin settlement's array into this caravan's array!
    // Never pull town Marshals (they stay to protect their settlement!).
    // If a chosen migrant is married to someone in the same town (who isn't a Marshal), their spouse migrates with them!
    const isTownMarshal = (npcId) => {
      if (this.registry.role[npcId] === NPC_ROLE.MARSHAL) return true;
      const prof = this.social?.profiles?.get(npcId);
      return prof?.job === 'marshal';
    };

    let guardAttempts = 0;
    while (members.length < initialSize && pool.length > minReserve && guardAttempts < 32) {
      guardAttempts++;
      const pickIdx = Math.floor(this.rng() * pool.length);
      const id = pool[pickIdx];
      if (isTownMarshal(id)) continue;
      this.registry.assignToGroup(id, originId, groupId, members);

      const spouseId = this.social ? this.social.getSpouseId(id) : -1;
      if (spouseId !== -1 && !isTownMarshal(spouseId) && members.length < initialSize && pool.includes(spouseId)) {
        this.registry.assignToGroup(spouseId, originId, groupId, members);
      }
    }
    if (members.length === 0) return null;

    const stats = this.registry.computeGroupStats(members);
    const destLoc = this.routes.byId.get(chosenRoute.toId);
    sampleRouteAt(chosenRoute, initialProgress, this._sampleOut);

    // Build real horse team (draft pullers + flanking mounts) — caravan travels as fast as its SLOWEST horse!
    const draftBreeds = isMerchant ? ['quarter_horse', 'morgan', 'draft'] : ['draft', 'warmblood', 'morgan'];
    const riderBreeds = ['quarter_horse', 'mustang', 'morgan', 'warmblood', 'thoroughbred'];
    const horseTeam = [];
    for (let hi = 0; hi < 2; hi++) {
      const br = draftBreeds[Math.floor(this.rng() * draftBreeds.length)];
      horseTeam.push(getBreedStats(br, { randomize: true, seed: (groupId * 7919) ^ (hi * 104729) }));
    }
    if (!isMerchant) {
      for (let ri = 0; ri < Math.min(2, Math.max(0, members.length - 1)); ri++) {
        const br = riderBreeds[Math.floor(this.rng() * riderBreeds.length)];
        horseTeam.push(getBreedStats(br, { randomize: true, seed: (groupId * 3137) ^ (ri * 5297) }));
      }
    }
    let slowestHorse = horseTeam[0];
    for (let hi = 1; hi < horseTeam.length; hi++) {
      if (horseTeam[hi].speedMult < slowestHorse.speedMult) slowestHorse = horseTeam[hi];
    }
    const cruiseSpeed = HORSE_STANDARD_STATS.walkSpeed * 0.94 * slowestHorse.speedMult;

    const hurryRun = Boolean(inHurry || (isMerchant && this.rng() < 0.35));

    // Place staging caravans in the town's open Caravan Staging Yard (never inside buildings!)
    let spawnX = this._sampleOut.x;
    let spawnZ = this._sampleOut.z;
    let spawnDirX = this._sampleOut.dirX;
    let spawnDirZ = this._sampleOut.dirZ;
    let spawnProgress = initialProgress === 0 ? 0.012 : initialProgress;
    if (isStaging && originLoc) {
      const yard = getSettlementStagingYard(originLoc);
      const routeLen = Math.max(250, chosenRoute.totalLength || 2000);
      if (yard) {
        spawnX = yard.x;
        spawnZ = yard.z;
        spawnDirX = yard.dirX;
        spawnDirZ = yard.dirZ;
        const yardDist = Math.hypot(yard.x - originLoc.x, yard.z - originLoc.z);
        spawnProgress = Math.min(0.08, Math.max(0.012, yardDist / routeLen));
      } else {
        spawnProgress = Math.min(0.09, ((originLoc.radiusX || 48) + 16) / routeLen);
        sampleRouteAt(chosenRoute, spawnProgress, this._sampleOut);
        spawnX = this._sampleOut.x;
        spawnZ = this._sampleOut.z;
        spawnDirX = this._sampleOut.dirX;
        spawnDirZ = this._sampleOut.dirZ;
      }
    }

    // Leader chooses a scheduled clock departure time (hurried gold deliverers may even leave at night!)
    const curHour = (this.simDays % 1) * 24;
    let departTimeHours = forcedDepartHours;
    if (departTimeHours === null) {
      if (hurryRun) {
        departTimeHours = (curHour + 1.5 + Math.floor(this.rng() * 3) * 0.5) % 24;
      } else {
        const daylightSlots = [6.5, 8.5, 10.5, 13.0, 15.5];
        const nextSlot = daylightSlots.find((h) => h > curHour + 0.8);
        departTimeHours = nextSlot !== undefined ? nextSlot : 6.5;
      }
    }
    const curDayFloor = Math.floor(this.simDays);
    const departSimDay = departTimeHours > curHour + 0.15
      ? curDayFloor + departTimeHours / 24
      : curDayFloor + 1 + departTimeHours / 24;

    const cargoVal = Math.round((hurryRun ? 85 : 35) + stats.totalWealth * 0.28 + this.rng() * 35);
    const labelPrefix = hurryRun ? 'Gold Express: ' : (isMerchant ? 'Freight: ' : '');

    // NPC caravans & merchants ONLY rent from the town's finite Wagon Yard pool (never spawn infinite wagons!)
    let rentedWagon = null;
    if (this.stableSystem) {
      const pref = isMerchant ? ['buckboard', 'prairie_schooner'] : ['prairie_schooner', 'buckboard'];
      rentedWagon = this.stableSystem.checkoutNpcWagon(originId, groupId, pref);
    }

    const group = {
      id: groupId,
      kind,
      name: `${labelPrefix}${originLoc?.name || originId} → ${destLoc?.name || chosenRoute.toId}`,
      fromId: originId,
      toId: chosenRoute.toId,
      route: chosenRoute,
      progress: spawnProgress,
      direction: 1,
      isLoop: false,
      pingPong: false,
      hasRentedWagon: this.stableSystem ? Boolean(rentedWagon) : undefined,
      rentedWagonType: rentedWagon ? rentedWagon.typeId : null,
      horseTeam,
      slowestBreedLabel: slowestHorse.breedLabel,
      cruiseSpeed,
      speed: isStaging ? 0 : cruiseSpeed,
      inHurry: hurryRun,
      departTimeHours,
      departClockLabel: formatClockHours(departTimeHours),
      departSimDay: isStaging ? departSimDay : 0,
      playerDriven: false,
      playerContractRole: null,
      x: spawnX,
      z: spawnZ,
      dirX: spawnDirX,
      dirZ: spawnDirZ,
      memberIds: members,
      targetSize,
      minReserve,
      nextRecruitSimDay: isStaging ? this.simDays + 0.016 + this.rng() * 0.014 : 0,
      cargoValue: cargoVal,
      mode: isStaging ? 'staging' : 'migrate',
      interceptTargetId: -1,
      retreatTimer: 0,
      encounterCooldown: 0,
      carriedReportIds: new Set(),
      _lastVisitedTownId: originId
    };

    this._loadGroupNewsFromSettlement(group, originId);
    this.groups.push(group);

    // Rich caravans sometimes generate word-of-mouth rumors along the trail!
    if (group.cargoValue >= 65 && this.rng() < 0.48) {
      this._spreadRumor({
        x: group.x,
        z: group.z,
        targetGroupId: group.id,
        targetLabel: group.name,
        value: group.cargoValue,
        expiresDay: this.simDays + 1.4
      });
    }

    if (initialProgress === 0) {
      this._logEvent(
        'migration',
        `Caravan of ${members.length} departed ${originLoc?.name} bound for ${destLoc?.name}.`,
        group.x,
        group.z
      );
    }
    return group;
  }

  _spreadRumor(rumor) {
    this.rumors.push(rumor);
    if (this.rumors.length > 16) this.rumors.shift();
  }

  _triggerSteamshipArrival() {
    const dormantCount = this.registry.dormantIds.length;
    if (dormantCount < 4) return;

    // Port Merrick is the primary Eastern seaboard immigration gateway (Cape Halcyon gets occasional ships too)
    const portId = this.rng() < 0.82 ? 'port_merrick' : 'cape_halcyon';
    const portLoc = this.routes.byId.get(portId);
    if (!portLoc) return;

    const batchSize = Math.min(dormantCount, 6 + Math.floor(this.rng() * 11));
    const arrivedIds = [];
    for (let k = 0; k < batchSize; k++) {
      const roll = this.rng();
      const role =
        roll < 0.56 ? NPC_ROLE.SETTLER :
        roll < 0.74 ? NPC_ROLE.MERCHANT :
        roll < 0.90 ? NPC_ROLE.ESCORT : NPC_ROLE.MINER;
      const id = this.registry.spawnIntoLocation(portId, portLoc.locIndex, role, NPC_FACTION.COLONIAL);
      if (id !== -1) {
        this.social?.ensureProfile(id, portLoc);
        arrivedIds.push(id);
      }
    }

    if (arrivedIds.length > 0) {
      this.social?.linkGroupBonds(arrivedIds, { allowSpouse: true });
      this.totalShipsArrived++;
      this._logEvent(
        'steamship',
        `Steamship docked at ${portLoc.name}, bringing ${arrivedIds.length} new Eastern travelers to the frontier.`,
        portLoc.x,
        portLoc.z
      );
    }
  }

  /**
   * Advances the off-screen numeric world simulation.
   * Called from main.js every frame, but only executes lightweight math every ~0.35s!
   */
  update(realDt, lightingCycleSpeed = 1.0) {
    this._lastExternalUpdateMs = performance.now();
    // If user explicitly boosted Sim speed on the map (>1x), run even if day/night cycle is paused!
    const baseSpeed = this.simSpeedMult > 1 ? Math.max(1.0, lightingCycleSpeed) : Math.max(0, lightingCycleSpeed);
    const effMult = baseSpeed * this.simSpeedMult;
    if (effMult <= 0) return;

    this._accumRealDt += realDt;
    if (this._accumRealDt < this._simTickInterval) return;

    const stepRealDt = Math.min(this._accumRealDt, 1.5);
    this._accumRealDt = 0;

    // Convert elapsed step into in-game days & world travel meters
    const dayDur = WORLD_CONFIG.dayDurationSeconds || 720;
    const simSeconds = stepRealDt * effMult;
    this.simDays += simSeconds / dayDur;

    // 1. Periodic Steamship Arrivals in the East (keeps population replenished!)
    if (this.simDays >= this._nextShipArrivalDay) {
      this._nextShipArrivalDay = this.simDays + 1.05 + this.rng() * 0.85;
      this._triggerSteamshipArrival();
    }

    // 2. Periodic Organic Migration & New Patrol Departures
    if (this.simDays >= this._nextMigrationCheckDay) {
      this._nextMigrationCheckDay = this.simDays + 0.14 + this.rng() * 0.16;
      this._maybeSpawnNewMigration();
    }

    // 3. Prune expired word-of-mouth rumors
    for (let i = this.rumors.length - 1; i >= 0; i--) {
      if (this.rumors[i].expiresDay <= this.simDays) {
        this.rumors.splice(i, 1);
      }
    }

    // 4. Advance all roaming groups along routes at true 1:1 real-world meters/second (matching player horse & wagons!)
    const travelMetersScale = simSeconds;
    for (let i = this.groups.length - 1; i >= 0; i--) {
      const g = this.groups[i];
      if (g.memberIds.length === 0) {
        if (g.hasRentedWagon) {
          this.stableSystem?.returnNpcWagon?.(g.id, g.fromId);
        }
        this.groups.splice(i, 1);
        continue;
      }

      if (g.encounterCooldown > 0) g.encounterCooldown = Math.max(0, g.encounterCooldown - simSeconds);
      if (g.retreatTimer > 0) {
        g.retreatTimer = Math.max(0, g.retreatTimer - simSeconds);
        if (g.retreatTimer === 0 && g.mode === 'retreat') g.mode = 'patrol';
      }

      // Check if an outlaw band hears a nearby word-of-mouth rumor of a wealthy caravan!
      if (g.kind === GROUP_KIND.OUTLAW && g.mode === 'patrol' && g.encounterCooldown <= 0 && this.rumors.length > 0) {
        this._checkOutlawRumorInterest(g);
      }

      // Staging caravans muster at town outskirts until the leader's scheduled departure time (or player rolls out!)
      const simHour = (this.simDays % 1) * 24;
      const isNight = simHour >= 20.5 || simHour < 5.5;

      if (g.mode === 'staging') {
        g.speed = 0;
        this._tickStagingRecruitment(g);
        if (g.departSimDay > 0 && this.simDays >= g.departSimDay) {
          this.departCaravanNow(g.id);
        }
        continue;
      }

      // If the player is physically driving this caravan's wagon, let playerController & npcHydrator drive its position!
      if (g.playerDriven) {
        continue;
      }

      // Periodic midday grazing pauses for Cowboy Cattle Drives so hands circle the herd calmly!
      if (g.kind === GROUP_KIND.COWBOYS && g.mode !== 'camp' && g.mode !== 'retreat') {
        if (g.grazingPauseTimer > 0) {
          g.grazingPauseTimer = Math.max(0, g.grazingPauseTimer - simSeconds);
          g.mode = 'grazing';
          g.speed = 0;
          continue;
        } else if (g.mode === 'grazing') {
          g.mode = 'patrol';
          g.speed = g.cruiseSpeed || HORSE_STANDARD_STATS.walkSpeed * 0.65;
        } else if (simHour >= 11.5 && simHour <= 14.5 && this.rng() < 0.008) {
          g.grazingPauseTimer = 75 + this.rng() * 85;
          g.mode = 'grazing';
          g.speed = 0;
          continue;
        }
      }

      // Nighttime Trail Camping: most caravans, merchants, cowboys & miners stop and make camp at night!
      // Hurried groups (like Gold Deliverers) push right through the night!
      const canCampAtNight =
        !g.inHurry &&
        (g.kind === GROUP_KIND.CARAVAN ||
          g.kind === GROUP_KIND.MERCHANT ||
          g.kind === GROUP_KIND.COWBOYS ||
          g.kind === GROUP_KIND.MINER);
      if (canCampAtNight && isNight) {
        if (g.mode !== 'camp') {
          g._preCampMode = g.mode;
          g._roadX = g.x;
          g._roadZ = g.z;
          // Pull camp off to the RIGHT side of the trail (~9.5m perpendicular) so wagons & fires never block the road!
          const perpX = -g.dirZ;
          const perpZ = g.dirX;
          const [cx, cz] = nudgeToDryLand(g.x + perpX * 9.5, g.z + perpZ * 9.5, this.macroWorld, { allowBridges: false });
          g.campX = cx;
          g.campZ = cz;
          g.x = cx - perpX * 2.2;
          g.z = cz - perpZ * 2.2;
          g.mode = 'camp';
          g.speed = 0;
        }
        continue;
      } else if (g.mode === 'camp' && !isNight) {
        g.mode = g._preCampMode || 'migrate';
        if (g._roadX !== undefined && g._roadZ !== undefined) {
          g.x = g._roadX;
          g.z = g._roadZ;
        }
        g.speed = g.cruiseSpeed || HORSE_STANDARD_STATS.walkSpeed * 0.85;
      }

      if (g.mode === 'intercept' && g.interceptTargetId !== -1) {
        this._stepInterceptGroup(g, travelMetersScale);
      } else {
        this._stepRouteGroup(g, travelMetersScale, i);
      }
      if (this.groups[i] === g) {
        this._checkGroupTownNewsExchange(g);
      }
    }

    // 5. Pairwise Proximity Checks for Natural Collisions & Encounters (~O(G^2) for ~20 groups = ~200 checks = <0.02 ms!)
    this._resolveGroupProximityEncounters();
  }

  _tickStagingRecruitment(g) {
    if (!g.targetSize || g.memberIds.length >= g.targetSize) return;
    if (this.simDays < (g.nextRecruitSimDay || 0)) return;
    g.nextRecruitSimDay = this.simDays + 0.020 + this.rng() * 0.014;

    const pool = this.registry.settlementPools.get(g.fromId);
    const reserve = g.minReserve || 6;
    if (!pool || pool.length <= reserve) return;

    // Townspeople hear about the mustering caravan and organically decide whether to join
    if (this.rng() > 0.42) return;

    const isTownMarshal = (npcId) => {
      if (this.registry.role[npcId] === NPC_ROLE.MARSHAL) return true;
      const prof = this.social?.profiles?.get(npcId);
      return prof?.job === 'marshal';
    };

    for (let attempt = 0; attempt < 10 && pool.length > reserve; attempt++) {
      const id = pool[Math.floor(this.rng() * pool.length)];
      if (isTownMarshal(id)) continue;
      this.registry.assignToGroup(id, g.fromId, g.id, g.memberIds);

      // Keep married couples together when room permits
      const spouseId = this.social ? this.social.getSpouseId(id) : -1;
      if (spouseId !== -1 && !isTownMarshal(spouseId) && g.memberIds.length < g.targetSize && pool.length > reserve && pool.includes(spouseId)) {
        this.registry.assignToGroup(spouseId, g.fromId, g.id, g.memberIds);
      }

      // Add a flanking outrider horse if this is a settler caravan growing past 2 founders
      if (g.kind === GROUP_KIND.CARAVAN && g.horseTeam && g.horseTeam.length < 4 && g.memberIds.length >= 3) {
        const riderBreeds = ['quarter_horse', 'mustang', 'morgan', 'warmblood', 'thoroughbred'];
        const br = riderBreeds[Math.floor(this.rng() * riderBreeds.length)];
        g.horseTeam.push(getBreedStats(br, { randomize: true, seed: (g.id * 3137) ^ (g.horseTeam.length * 5297) }));
      }
      break;
    }
  }

  departCaravanNow(groupId) {
    const g = this.groups.find((gr) => gr.id === groupId);
    if (!g || (g.kind !== GROUP_KIND.CARAVAN && g.kind !== GROUP_KIND.MERCHANT)) return false;
    if (g.mode !== 'staging') return true;
    g.mode = 'migrate';
    g.departSimDay = 0;
    g.speed = g.cruiseSpeed || HORSE_STANDARD_STATS.walkSpeed * 0.85;
    this._townCaravanCooldowns.set(g.fromId, this.simDays + 0.22);
    this._loadGroupNewsFromSettlement(g, g.fromId);
    const originLoc = this.routes.byId.get(g.fromId);
    const destLoc = this.routes.byId.get(g.toId);
    this._logEvent(
      'migration',
      `${g.kind === GROUP_KIND.MERCHANT ? 'Merchant convoy' : 'Caravan'} of ${g.memberIds.length} rolled out from ${originLoc?.name || g.fromId} toward ${destLoc?.name || g.toId}.`,
      g.x,
      g.z,
      { originSettlementId: g.fromId, originGroupId: g.id }
    );
    return true;
  }

  _maybeSpawnNewMigration() {
    let caravanCount = 0;
    let merchantCount = 0;
    let outlawCount = 0;
    for (let i = 0; i < this.groups.length; i++) {
      if (this.groups[i].kind === GROUP_KIND.CARAVAN) caravanCount++;
      else if (this.groups[i].kind === GROUP_KIND.MERCHANT) merchantCount++;
      else if (this.groups[i].kind === GROUP_KIND.OUTLAW) outlawCount++;
    }

    if (merchantCount < 4) {
      const candidates = this.macroWorld.settlements.filter((s) => {
        const pool = this.registry.settlementPools.get(s.id);
        return pool && pool.length >= 10;
      });
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(this.rng() * candidates.length)];
        this._tryLaunchCaravanFrom(pick.id, 0, { kind: GROUP_KIND.MERCHANT, staging: true });
      }
    }

    if (caravanCount < 8) {
      // Pick an eastern or mid-frontier settlement with surplus population
      const candidates = this.macroWorld.settlements.filter((s) => {
        const pool = this.registry.settlementPools.get(s.id);
        return pool && pool.length >= (s.tier === 'port_city' ? 23 : 12);
      });
      if (candidates.length > 0) {
        // Slightly weight Port Merrick & larger towns as migration hubs
        const pick = candidates[Math.floor(this.rng() * candidates.length)];
        this._tryLaunchCaravanFrom(pick.id, 0);
      }
    }

    // Occasionally replace a wiped-out outlaw band from the dormant pool
    if (outlawCount < 3 && this.registry.dormantIds.length >= 6 && this.rng() < 0.25) {
      const rt = this.routes.outlawRoutes[Math.floor(this.rng() * this.routes.outlawRoutes.length)];
      this._launchWildernessGroup(GROUP_KIND.OUTLAW, rt, {
        role: NPC_ROLE.OUTLAW,
        faction: NPC_FACTION.OUTLAW,
        count: 2 + Math.floor(this.rng() * 3),
        speed: HORSE_STANDARD_STATS.trotSpeed * 0.78 + this.rng() * 1.5,
        progress: this.rng(),
        name: `Outlaw Band (${rt.label})`
      });
    }
  }

  _checkOutlawRumorInterest(outlawGroup) {
    const stats = this.registry.computeGroupStats(outlawGroup.memberIds);
    for (let i = 0; i < this.rumors.length; i++) {
      const rm = this.rumors[i];
      const d = Math.hypot(outlawGroup.x - rm.x, outlawGroup.z - rm.z);
      if (d < 6800 && rm.value >= 60 && stats.avgNerve > 48 && this.rng() < 0.08) {
        const target = this.groups.find((gr) => gr.id === rm.targetGroupId);
        if (target && target.memberIds.length > 0) {
          outlawGroup.mode = 'intercept';
          outlawGroup.interceptTargetId = target.id;
          this._logEvent(
            'rumor',
            `Word of ${rm.targetLabel} reached an outlaw band near ${this._nearestPlaceName(outlawGroup.x, outlawGroup.z)}.`,
            outlawGroup.x,
            outlawGroup.z
          );
          return;
        }
      }
    }
  }

  _stepInterceptGroup(g, travelMetersScale) {
    const target = this.groups.find((gr) => gr.id === g.interceptTargetId);
    if (!target || target.memberIds.length === 0) {
      g.mode = 'patrol';
      g.interceptTargetId = -1;
      return;
    }

    const dx = target.x - g.x;
    const dz = target.z - g.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 9500) {
      // Target got too far away -> give up chase and return to patrol
      g.mode = 'patrol';
      g.interceptTargetId = -1;
      return;
    }
    if (dist > 1) {
      // Mounted intercept rides at a brisk Canter (~1.3x patrol trot, up to ~8.8 m/s) while staying strictly on dry land!
      const step = Math.min(dist, Math.min(HORSE_STANDARD_STATS.canterSpeed, g.speed * 1.30) * travelMetersScale);
      g.dirX = dx / dist;
      g.dirZ = dz / dist;
      const [safeX, safeZ] = nudgeToDryLand(g.x + g.dirX * step, g.z + g.dirZ * step, this.macroWorld, { allowBridges: true });
      g.x = safeX;
      g.z = safeZ;
    }
  }

  _stepRouteGroup(g, travelMetersScale, arrayIdx) {
    const deltaProg = (g.speed * travelMetersScale) / g.route.totalLen;
    g.progress += deltaProg * g.direction;

    if (g.progress >= 1.0) {
      if (g.isLoop) {
        g.progress -= 1.0;
      } else if (g.pingPong) {
        g.progress = 1.0;
        g.direction = -1;
      } else {
        // Reached destination settlement -> move all integer NPC IDs into destination settlement array!
        this._completeGroupArrival(g, arrayIdx);
        return;
      }
    } else if (g.progress <= 0.0) {
      if (g.isLoop) {
        g.progress += 1.0;
      } else if (g.pingPong) {
        g.progress = 0.0;
        g.direction = 1;
      }
    }

    sampleRouteAt(g.route, g.progress, this._sampleOut);
    g.x = this._sampleOut.x;
    g.z = this._sampleOut.z;
    g.dirX = this._sampleOut.dirX * g.direction;
    g.dirZ = this._sampleOut.dirZ * g.direction;
  }

  _completeGroupArrival(g, arrayIdx) {
    const destLoc = this.routes.byId.get(g.toId);
    const arrivedCount = g.memberIds.length;
    if (destLoc) {
      // Return any NPC-rented wagon to the destination town's finite Wagon Yard pool!
      if (g.hasRentedWagon) {
        this.stableSystem?.returnNpcWagon?.(g.id, destLoc.id);
      }
      // Deliver all physically carried frontier news & witness descriptions to the arrival settlement!
      this._deliverGroupNewsToSettlement(g, destLoc.id, destLoc.name);
      while (g.memberIds.length > 0) {
        const id = g.memberIds[g.memberIds.length - 1];
        this.registry.settleIntoLocation(id, g.memberIds, destLoc.id, destLoc.locIndex);
      }
      this.totalMigrationsCompleted++;
      this._logEvent(
        'arrival',
        `Caravan of ${arrivedCount} arrived safely in ${destLoc.name}.`,
        destLoc.x,
        destLoc.z,
        { originSettlementId: destLoc.id }
      );
    }
    this.groupNews.delete(g.id);
    this.groups.splice(arrayIdx, 1);
  }

  _resolveGroupProximityEncounters() {
    const encounterDistSq = 480 * 480; // ~480m macro trail encounter threshold
    for (let i = 0; i < this.groups.length; i++) {
      const a = this.groups[i];
      if (a.memberIds.length === 0 || a.encounterCooldown > 0) continue;

      for (let j = i + 1; j < this.groups.length; j++) {
        const b = this.groups[j];
        if (b.memberIds.length === 0 || b.encounterCooldown > 0) continue;

        const dx = a.x - b.x;
        const dz = a.z - b.z;
        if (dx * dx + dz * dz > encounterDistSq) continue;

        this._handleEncounter(a, b);
      }
    }
  }

  _handleEncounter(a, b) {
    // Cooldown prevents repeating the same encounter every tick while passing
    a.encounterCooldown = 95;
    b.encounterCooldown = 95;
    this.totalEncounters++;

    const place = this._nearestPlaceName((a.x + b.x) * 0.5, (a.z + b.z) * 0.5);
    const aOutlaw = a.kind === GROUP_KIND.OUTLAW;
    const bOutlaw = b.kind === GROUP_KIND.OUTLAW;
    const aNative = a.kind === GROUP_KIND.NATIVE_PATROL;
    const bNative = b.kind === GROUP_KIND.NATIVE_PATROL;
    const aMarshal = a.kind === GROUP_KIND.MARSHAL;
    const bMarshal = b.kind === GROUP_KIND.MARSHAL;

    // Case 1: Outlaw Band crosses paths with a non-outlaw group!
    if (aOutlaw !== bOutlaw) {
      const outlaws = aOutlaw ? a : b;
      const target = aOutlaw ? b : a;
      this._resolveOutlawEncounter(outlaws, target, place);
      return;
    }

    // Case 2: Native Patrol crosses paths with Settlers, Cowboys, Miners, or Marshals
    if (aNative !== bNative) {
      const nativeGrp = aNative ? a : b;
      const other = aNative ? b : a;
      const roll = this.rng();
      if (roll < 0.52) {
        this._logEvent('trade', `${nativeGrp.name} traded supplies peacefully with ${other.name} near ${place}.`, nativeGrp.x, nativeGrp.z);
      } else if (roll < 0.86) {
        this._logEvent('passing', `${nativeGrp.name} observed ${other.name} passing near ${place}.`, nativeGrp.x, nativeGrp.z);
      } else {
        this._logEvent('warning', `${nativeGrp.name} warned ${other.name} away from sacred grounds near ${place}.`, nativeGrp.x, nativeGrp.z);
      }
      return;
    }

    // Case 3: Friendly / Neutral Frontier Travelers crossing paths (physically swap word & trail news!)
    if (!aOutlaw && !bOutlaw) {
      this._exchangeNewsBetweenGroups(a, b);
      if (aMarshal || bMarshal) {
        const other = aMarshal ? b : a;
        this._logEvent('passing', `Marshal Posse checked in with ${other.name} on the trail near ${place}.`, a.x, a.z, { originGroupId: a.id });
      } else if (this.rng() < 0.45) {
        this._logEvent('passing', `${a.name} and ${b.name} crossed paths and swapped frontier news near ${place}.`, a.x, a.z, { originGroupId: a.id });
        // Word of a wealthy caravan can organically spread when travelers pass!
        const rich = a.cargoValue >= b.cargoValue ? a : b;
        if (rich.kind === GROUP_KIND.CARAVAN && rich.cargoValue >= 55 && this.rng() < 0.38) {
          this._spreadRumor({
            x: rich.x,
            z: rich.z,
            targetGroupId: rich.id,
            targetLabel: rich.name,
            value: rich.cargoValue,
            expiresDay: this.simDays + 1.2
          });
        }
      }
    }
  }

  _resolveOutlawEncounter(outlaws, target, place) {
    const oStats = this.registry.computeGroupStats(outlaws.memberIds);
    const tStats = this.registry.computeGroupStats(target.memberIds);
    const luckOutlaw = 0.84 + this.rng() * 0.34;
    const luckTarget = 0.84 + this.rng() * 0.34;

    const effOutlaw = oStats.power * luckOutlaw;
    const effTarget = tStats.power * luckTarget;

    // 1. Smart Outlaw Back-Off! (Outlaws aren't suicidal—they size up the target first!)
    const isStrongerTarget = effTarget > effOutlaw * 1.08;
    const lowValueSkip = target.cargoValue < 28 && this.rng() < 0.55;
    if (isStrongerTarget || lowValueSkip || (target.kind === GROUP_KIND.MARSHAL && effTarget >= effOutlaw * 0.85)) {
      outlaws.mode = 'retreat';
      outlaws.interceptTargetId = -1;
      outlaws.retreatTimer = 45;
      outlaws.direction *= -1;
      this._logEvent(
        'backoff',
        `${outlaws.name} sized up ${target.name} near ${place} and smartly backed off.`,
        outlaws.x,
        outlaws.z
      );
      return;
    }

    // 2. Bloodless Hold-Up / Tribute if outlaws clearly outmatch a low-nerve group
    if (effOutlaw > effTarget * 1.42 && tStats.avgNerve < 54 && target.kind !== GROUP_KIND.MARSHAL && target.kind !== GROUP_KIND.NATIVE_PATROL) {
      const stolen = Math.round(target.cargoValue * (0.35 + this.rng() * 0.35));
      target.cargoValue = Math.max(5, target.cargoValue - stolen);
      outlaws.cargoValue += stolen;
      outlaws.mode = 'patrol';
      outlaws.interceptTargetId = -1;
      this._logEvent(
        'holdup',
        `${outlaws.name} held up ${target.name} near ${place} — cargo surrendered with no bloodshed.`,
        outlaws.x,
        outlaws.z
      );
      return;
    }

    // 3. Stat-Driven Skirmish (with randomness)
    outlaws.mode = 'patrol';
    outlaws.interceptTargetId = -1;

    if (effOutlaw > effTarget) {
      // Outlaws win skirmish -> loot cargo, possible 1 casualty on target side
      const stolen = Math.round(target.cargoValue * 0.55);
      target.cargoValue = Math.max(0, target.cargoValue - stolen);
      outlaws.cargoValue += stolen;

      let casualtyNote = '';
      if (target.memberIds.length > 0 && this.rng() < 0.52) {
        const fallenId = target.memberIds[Math.floor(this.rng() * target.memberIds.length)];
        this.registry.retireToDormant(fallenId, target.memberIds);
        casualtyNote = ' (1 lost)';
      }
      this._logEvent(
        'skirmish',
        `${outlaws.name} raided ${target.name} near ${place}${casualtyNote}.`,
        outlaws.x,
        outlaws.z
      );
    } else {
      // Defenders repel outlaws! Possible 1 outlaw casualty
      outlaws.mode = 'retreat';
      outlaws.retreatTimer = 60;
      outlaws.direction *= -1;
      let outlawLoss = '';
      if (outlaws.memberIds.length > 0 && this.rng() < 0.58) {
        const fallenId = outlaws.memberIds[Math.floor(this.rng() * outlaws.memberIds.length)];
        this.registry.retireToDormant(fallenId, outlaws.memberIds);
        outlawLoss = ' (1 outlaw downed)';
      }
      this._logEvent(
        'repelled',
        `${target.name} fought off ${outlaws.name} near ${place}${outlawLoss}!`,
        target.x,
        target.z
      );
    }
  }

  // --- Read-Only Inspection & Future Phase 2 Hydration Queries ---

  getSettlementPopulation(locationId) {
    const arr = this.registry.settlementPools.get(locationId);
    return arr ? arr.length : 0;
  }

  getGroupsNear(x, z, radius = 150) {
    const rSq = radius * radius;
    const hits = [];
    for (let i = 0; i < this.groups.length; i++) {
      const g = this.groups[i];
      const dx = g.x - x;
      const dz = g.z - z;
      if (dx * dx + dz * dz <= rSq) hits.push(g);
    }
    return hits;
  }

  getSummary() {
    let settled = 0;
    let roaming = 0;
    for (const arr of this.registry.settlementPools.values()) settled += arr.length;
    for (let i = 0; i < this.groups.length; i++) roaming += this.groups[i].memberIds.length;
    return {
      poolSize: this.registry.poolSize,
      settled,
      roaming,
      dormant: this.registry.dormantIds.length,
      activeGroups: this.groups.length,
      rumors: this.rumors.length,
      shipsArrived: this.totalShipsArrived,
      migrationsCompleted: this.totalMigrationsCompleted,
      encounters: this.totalEncounters,
      simTime: this._formatSimTime()
    };
  }
}

let _sharedNpcWorldSim = null;

export function createNpcWorldSimulation(opts) {
  _sharedNpcWorldSim = new NpcWorldSimulation(opts);
  return _sharedNpcWorldSim;
}

export function getNpcWorldSimulation() {
  if (!_sharedNpcWorldSim) {
    _sharedNpcWorldSim = new NpcWorldSimulation();
  }
  return _sharedNpcWorldSim;
}
