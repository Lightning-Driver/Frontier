// Fixed-ID Numeric NPC Population Pool (Structure-of-Arrays)
// Each NPC in the 40 km x 25 km frontier is represented by a single integer ID (0 .. POOL_SIZE - 1).
// Integer IDs move cleanly in O(1) between settlement arrays, active roaming group arrays, and the dormant replenishment pool.

export const NPC_POOL_SIZE = 480;

export const NPC_ROLE = Object.freeze({
  DORMANT: 0,
  SETTLER: 1,
  MERCHANT: 2,
  ESCORT: 3,
  MARSHAL: 4,
  COWBOY: 5,
  MINER: 6,
  OUTLAW: 7,
  NATIVE_SCOUT: 8
});

export const NPC_ROLE_LABELS = Object.freeze({
  [NPC_ROLE.DORMANT]: 'Unassigned',
  [NPC_ROLE.SETTLER]: 'Settler',
  [NPC_ROLE.MERCHANT]: 'Merchant',
  [NPC_ROLE.ESCORT]: 'Caravan Guard',
  [NPC_ROLE.MARSHAL]: 'Marshal',
  [NPC_ROLE.COWBOY]: 'Cowboy',
  [NPC_ROLE.MINER]: 'Prospector',
  [NPC_ROLE.OUTLAW]: 'Outlaw',
  [NPC_ROLE.NATIVE_SCOUT]: 'Tribal Scout'
});

export const NPC_STATE = Object.freeze({
  DORMANT: 0,
  SETTLED: 1,
  ROAMING: 2
});

export const NPC_FACTION = Object.freeze({
  COLONIAL: 0,
  OUTLAW: 1,
  NATIVE_NORTH: 2,
  NATIVE_PLAINS: 3,
  NATIVE_CANYON: 4
});

// O(1) swap-and-pop removal of an integer ID from an array (zero splice shifting!)
export function removeIdSwapPop(arr, id) {
  const idx = arr.indexOf(id);
  if (idx === -1) return false;
  const last = arr.length - 1;
  if (idx !== last) {
    arr[idx] = arr[last];
  }
  arr.pop();
  return true;
}

// Fast deterministic PRNG for reproducible NPC stats & future Phase 2 CharacterRig hydration
export function createSeededRng(seed = 186501) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class NpcRegistry {
  constructor(poolSize = NPC_POOL_SIZE, seed = 186501) {
    this.poolSize = poolSize;
    this.rng = createSeededRng(seed);

    // Flat typed arrays: < 25 KB total for hundreds of persistent frontier NPCs
    this.seed = new Uint32Array(poolSize);
    this.role = new Uint8Array(poolSize);
    this.state = new Uint8Array(poolSize);
    this.faction = new Uint8Array(poolSize);
    this.locationIdx = new Int16Array(poolSize);
    this.groupId = new Int32Array(poolSize);

    // Individual gameplay statistics (0..100) driving off-screen decisions & Phase 2 combat/AI
    this.combat = new Uint8Array(poolSize);
    this.nerve = new Uint8Array(poolSize);
    this.wealth = new Uint8Array(poolSize);
    this.health = new Uint8Array(poolSize);

    // Pure integer ID buckets
    this.dormantIds = [];
    this.settlementPools = new Map(); // locationKey -> number[] of NPC IDs

    this.locationIdx.fill(-1);
    this.groupId.fill(-1);

    for (let id = 0; id < poolSize; id++) {
      this.seed[id] = ((id + 1) * 2654435761) >>> 0;
      this.role[id] = NPC_ROLE.DORMANT;
      this.state[id] = NPC_STATE.DORMANT;
      this.health[id] = 0;
      this.dormantIds.push(id);
    }
  }

  registerLocationPool(locationKey) {
    if (!this.settlementPools.has(locationKey)) {
      this.settlementPools.set(locationKey, []);
    }
    return this.settlementPools.get(locationKey);
  }

  /**
   * Initializes an NPC ID's role, faction & stats from archetype ranges.
   */
  configureNpc(id, role, faction = NPC_FACTION.COLONIAL) {
    const r = this.rng;
    this.role[id] = role;
    this.faction[id] = faction;
    this.health[id] = 100;
    // Fresh deterministic visual seed on birth/arrival so Phase 2 hydrates unique faces & clothes!
    this.seed[id] = ((this.seed[id] ^ ((r() * 0xffffffff) >>> 0)) >>> 0) || (id + 1865);

    switch (role) {
      case NPC_ROLE.ESCORT:
        this.combat[id] = Math.round(52 + r() * 34);
        this.nerve[id] = Math.round(56 + r() * 32);
        this.wealth[id] = Math.round(14 + r() * 24);
        break;
      case NPC_ROLE.MARSHAL:
        this.combat[id] = Math.round(62 + r() * 30);
        this.nerve[id] = Math.round(68 + r() * 26);
        this.wealth[id] = Math.round(18 + r() * 22);
        break;
      case NPC_ROLE.OUTLAW:
        this.combat[id] = Math.round(46 + r() * 38);
        this.nerve[id] = Math.round(42 + r() * 44);
        this.wealth[id] = Math.round(12 + r() * 48);
        break;
      case NPC_ROLE.NATIVE_SCOUT:
        this.combat[id] = Math.round(56 + r() * 32);
        this.nerve[id] = Math.round(62 + r() * 30);
        this.wealth[id] = Math.round(10 + r() * 28);
        break;
      case NPC_ROLE.COWBOY:
        this.combat[id] = Math.round(38 + r() * 32);
        this.nerve[id] = Math.round(50 + r() * 32);
        this.wealth[id] = Math.round(22 + r() * 36);
        break;
      case NPC_ROLE.MINER:
        this.combat[id] = Math.round(26 + r() * 32);
        this.nerve[id] = Math.round(42 + r() * 36);
        this.wealth[id] = Math.round(20 + r() * 72);
        break;
      case NPC_ROLE.MERCHANT:
        this.combat[id] = Math.round(18 + r() * 26);
        this.nerve[id] = Math.round(28 + r() * 34);
        this.wealth[id] = Math.round(45 + r() * 50);
        break;
      default: // SETTLER
        this.combat[id] = Math.round(14 + r() * 28);
        this.nerve[id] = Math.round(26 + r() * 38);
        this.wealth[id] = Math.round(12 + r() * 34);
        break;
    }
  }

  /**
   * Pulls a dormant NPC ID from the pool and stations them inside a settlement/village array.
   */
  spawnIntoLocation(locationKey, locationIdx, role, faction = NPC_FACTION.COLONIAL) {
    if (this.dormantIds.length === 0) return -1;
    const id = this.dormantIds.pop();
    this.configureNpc(id, role, faction);
    this.state[id] = NPC_STATE.SETTLED;
    this.locationIdx[id] = locationIdx;
    this.groupId[id] = -1;
    const pool = this.registerLocationPool(locationKey);
    pool.push(id);
    return id;
  }

  /**
   * Moves an existing settled NPC ID from a settlement array into an active roaming group array.
   */
  assignToGroup(id, fromLocationKey, groupId, groupMemberArr) {
    if (fromLocationKey) {
      const pool = this.settlementPools.get(fromLocationKey);
      if (pool) removeIdSwapPop(pool, id);
    }
    this.state[id] = NPC_STATE.ROAMING;
    this.locationIdx[id] = -1;
    this.groupId[id] = groupId;
    groupMemberArr.push(id);
  }

  /**
   * Moves an NPC ID from a roaming group into a destination settlement array.
   */
  settleIntoLocation(id, groupMemberArr, toLocationKey, toLocationIdx) {
    if (groupMemberArr) removeIdSwapPop(groupMemberArr, id);
    this.state[id] = NPC_STATE.SETTLED;
    this.locationIdx[id] = toLocationIdx;
    this.groupId[id] = -1;
    const pool = this.registerLocationPool(toLocationKey);
    pool.push(id);
  }

  /**
   * Returns a fallen/retired NPC ID back to the dormant pool so future Eastern steamships can replenish them.
   */
  retireToDormant(id, sourceArray = null) {
    if (sourceArray) removeIdSwapPop(sourceArray, id);
    this.role[id] = NPC_ROLE.DORMANT;
    this.state[id] = NPC_STATE.DORMANT;
    this.locationIdx[id] = -1;
    this.groupId[id] = -1;
    this.health[id] = 0;
    this.wealth[id] = 0;
    this.dormantIds.push(id);
  }

  computeGroupStats(memberIds) {
    const count = memberIds.length;
    if (count === 0) {
      return { count: 0, power: 0, avgNerve: 0, totalWealth: 0, armedCount: 0 };
    }
    let combatSum = 0;
    let nerveSum = 0;
    let wealthSum = 0;
    let armedCount = 0;
    for (let i = 0; i < count; i++) {
      const id = memberIds[i];
      const c = this.combat[id];
      combatSum += c;
      nerveSum += this.nerve[id];
      wealthSum += this.wealth[id];
      if (c >= 42) armedCount++;
    }
    // Group synergy bonus for larger armed groups
    const power = combatSum * (1 + Math.min(0.45, (count - 1) * 0.08));
    return {
      count,
      power,
      avgNerve: nerveSum / count,
      totalWealth: wealthSum,
      armedCount
    };
  }
}
