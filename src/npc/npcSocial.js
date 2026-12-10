// Rich 1865 Frontier NPC Identity, Jobs, Personalities & Relationship Graph
// Attaches persistent names, specific occupations, traits, home/work assignments,
// and bilateral relationships (married, partner, friend, sibling, rival) to every
// integer NPC ID in the 480-slot NpcRegistry!

import { NPC_FACTION, NPC_ROLE, createSeededRng } from './npcRegistry.js';

export const NPC_JOB = Object.freeze({
  TAILOR: 'tailor',
  BARTENDER: 'bartender',
  BANKER: 'banker',
  MARSHAL: 'marshal',
  BLACKSMITH: 'blacksmith',
  STABLEHAND: 'stablehand',
  STATIONMASTER: 'stationmaster',
  DOCKWORKER: 'dockworker',
  FOUNDRY_WORKER: 'foundry_worker',
  MERCHANT: 'merchant',
  CARAVAN_GUARD: 'caravan_guard',
  TEAMSTER: 'teamster',
  HOMESTEADER: 'homesteader',
  COWBOY: 'cowboy',
  MINER: 'miner',
  OUTLAW: 'outlaw',
  TRIBAL_SCOUT: 'tribal_scout',
  TRIBAL_HUNTER: 'tribal_hunter',
  TRIBAL_CRAFTER: 'tribal_crafter',
  TRIBAL_ELDER: 'tribal_elder'
});

export const NPC_JOB_META = Object.freeze({
  [NPC_JOB.TAILOR]:         { label: 'Tailor & Outfitter',  workAnchor: 'outfitter',    curfewStayOut: false },
  [NPC_JOB.BARTENDER]:      { label: 'Tavernkeeper',        workAnchor: 'tavern',       curfewStayOut: true  },
  [NPC_JOB.BANKER]:         { label: 'Banker & Assayer',    workAnchor: 'bank',         curfewStayOut: false },
  [NPC_JOB.MARSHAL]:        { label: 'Town Marshal',        workAnchor: 'marshal',      curfewStayOut: true  },
  [NPC_JOB.BLACKSMITH]:     { label: 'Blacksmith',          workAnchor: 'livery',       curfewStayOut: false },
  [NPC_JOB.STABLEHAND]:     { label: 'Livery Hand',         workAnchor: 'livery',       curfewStayOut: false },
  [NPC_JOB.STATIONMASTER]:  { label: 'Rail Stationmaster',  workAnchor: 'depot',        curfewStayOut: false },
  [NPC_JOB.DOCKWORKER]:     { label: 'Harbor Dockworker',   workAnchor: 'docks',        curfewStayOut: false },
  [NPC_JOB.FOUNDRY_WORKER]: { label: 'Ironworks Smith',     workAnchor: 'foundry',      curfewStayOut: false },
  [NPC_JOB.MERCHANT]:       { label: 'Frontier Merchant',   workAnchor: 'market',       curfewStayOut: false },
  [NPC_JOB.CARAVAN_GUARD]:  { label: 'Caravan Outrider',    workAnchor: 'caravan_yard', curfewStayOut: true  },
  [NPC_JOB.TEAMSTER]:       { label: 'Wagon Teamster',      workAnchor: 'caravan_yard', curfewStayOut: false },
  [NPC_JOB.HOMESTEADER]:    { label: 'Town Resident',       workAnchor: 'plaza',        curfewStayOut: false },
  [NPC_JOB.COWBOY]:         { label: 'Cattle Drover',       workAnchor: 'livery',       curfewStayOut: false },
  [NPC_JOB.MINER]:          { label: 'Gold Prospector',     workAnchor: 'market',       curfewStayOut: false },
  [NPC_JOB.OUTLAW]:         { label: 'Frontier Drifter',    workAnchor: 'tavern',       curfewStayOut: true  },
  [NPC_JOB.TRIBAL_SCOUT]:   { label: 'Tribal Scout',        workAnchor: 'perimeter',    curfewStayOut: true  },
  [NPC_JOB.TRIBAL_HUNTER]:  { label: 'Tribal Hunter',       workAnchor: 'camp_fire',    curfewStayOut: false },
  [NPC_JOB.TRIBAL_CRAFTER]: { label: 'Hide & Bead Crafter', workAnchor: 'lodge_ring',   curfewStayOut: false },
  [NPC_JOB.TRIBAL_ELDER]:   { label: 'Village Elder',       workAnchor: 'camp_fire',    curfewStayOut: false }
});

export const REL_TYPE = Object.freeze({
  MARRIED: 'married',
  PARTNER: 'partner',
  FRIEND: 'friend',
  SIBLING: 'sibling',
  RIVAL: 'rival'
});

const REL_LABELS = Object.freeze({
  [REL_TYPE.MARRIED]: 'Married to',
  [REL_TYPE.PARTNER]: 'Work partner of',
  [REL_TYPE.FRIEND]: 'Close friend of',
  [REL_TYPE.SIBLING]: 'Sibling of',
  [REL_TYPE.RIVAL]: 'Rival of'
});

const FIRST_NAMES_MASC = [
  'Arthur', 'Caleb', 'Silas', 'Elias', 'Nathaniel', 'Gideon', 'Thomas', 'Samuel',
  'Josiah', 'Ezra', 'Henry', 'Wyatt', 'Amos', 'Abraham', 'Daniel', 'Rufus',
  'Harlan', 'Jesse', 'Owen', 'Otis', 'Hiram', 'Walter', 'Frank', 'Isaac',
  'Bram', 'Levi', 'Jasper', 'Cole', 'Miles', 'Emmett', 'Wesley', 'Phineas'
];

const FIRST_NAMES_FEM = [
  'Clara', 'Abigail', 'Martha', 'Hannah', 'Evelyn', 'Nora', 'Lydia', 'Esther',
  'Mabel', 'Ruth', 'Sarah', 'Cora', 'Nellie', 'Beatrice', 'Ada', 'Mae',
  'Josephine', 'Florence', 'Miriam', 'Ruby', 'Alma', 'Hazel', 'Edith', 'Hattie',
  'Lillian', 'Fanny', 'Pearl', 'Irene', 'Eliza', 'Sadie', 'Bessie', 'Grace'
];

const FIRST_NAMES_NEUTRAL = [
  'Rowan', 'Morgan', 'Ellis', 'Quinn', 'Avery', 'Jules', 'Sidney', 'Lee', 'Francis', 'Marion'
];

const SURNAMES = [
  'Mercer', 'Boone', 'Calloway', 'Halloway', 'Vance', 'Whitaker', 'Thornton', 'Prescott',
  'Caldwell', 'Finch', 'Hargrave', 'Pritchard', 'Garrison', 'Alder', 'Bramwell', 'Maddox',
  'Sutton', 'Kincaid', 'Davenport', 'Lockwood', 'Barker', 'Tanner', 'Cooper', 'Miller',
  'Fletcher', 'Sawyer', 'Graves', 'Holliday', 'Langford', 'McAllister', 'Rutherford', 'Sloan',
  'Oakhurst', 'Redfield', 'Hawkins', 'Pendleton', 'Keene', 'Dalton', 'Barrow', 'Driscoll'
];

const NATIVE_NAMES_MASC = [
  'Takoda', 'Chayton', 'Koda', 'Nodin', 'Taima', 'Mato', 'Kangee', 'Wapi',
  'Chaska', 'Kohana', 'Sora', 'Ahote', 'Nawkaw', 'Hakan', 'Yuma', 'Taza'
];

const NATIVE_NAMES_FEM = [
  'Aiyana', 'Winona', 'Kaya', 'Halona', 'Nita', 'Tala', 'Chenoa', 'Dyani',
  'Mika', 'Sihu', 'Onawa', 'Nayeli', 'Pavati', 'Lomasi', 'Kimi', 'Yoki'
];

const NATIVE_CLAN_TITLES = [
  'of the Cedar Wind', 'of Silver Creek', 'of Red Stone', 'of Tall Pines',
  'of the High Sun', 'of Swift Water', 'of White Birch', 'of Dawn Ridge'
];

const PERSONALITIES = [
  'Warm', 'Stoic', 'Sharp-Eyed', 'Boisterous', 'Weary', 'Cautious', 'Optimistic', 'Gruff', 'Curious', 'Steadfast'
];

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export class NpcSocialGraph {
  constructor(registry, macroWorld, seed = 186577) {
    this.registry = registry;
    this.macroWorld = macroWorld;
    this.rng = createSeededRng(seed);

    // Map<npcId, profile>
    this.profiles = new Map();

    // Pre-assign identities, jobs, and social relationships for every initial resident
    this._buildAllProfiles();
    this._buildInitialTownRelationships();
  }

  _isNativeFaction(faction) {
    return (
      faction === NPC_FACTION.NATIVE_NORTH ||
      faction === NPC_FACTION.NATIVE_PLAINS ||
      faction === NPC_FACTION.NATIVE_CANYON
    );
  }

  /**
   * Ensures any NPC ID (including fresh steamship arrivals!) has a complete persistent
   * name, gender, age, job, personality, home slot, and relationship list.
   */
  ensureProfile(id, locationMeta = null) {
    const existing = this.profiles.get(id);
    if (existing && existing.seed === this.registry.seed[id]) {
      return existing;
    }

    const r = createSeededRng((this.registry.seed[id] ^ (id * 2654435761)) >>> 0);
    const role = this.registry.role[id];
    const faction = this.registry.faction[id];
    const isNative = this._isNativeFaction(faction) || role === NPC_ROLE.NATIVE_SCOUT;

    // Realistic gender distribution tailored slightly by historical 1865 frontier jobs (while inclusive!)
    let genderRoll = r();
    let gender = 'masculine';
    if (role === NPC_ROLE.SETTLER || role === NPC_ROLE.MERCHANT) {
      gender = genderRoll < 0.46 ? 'masculine' : genderRoll < 0.94 ? 'feminine' : 'androgynous';
    } else if (role === NPC_ROLE.NATIVE_SCOUT) {
      gender = genderRoll < 0.54 ? 'masculine' : genderRoll < 0.96 ? 'feminine' : 'androgynous';
    } else if (role === NPC_ROLE.OUTLAW || role === NPC_ROLE.MARSHAL || role === NPC_ROLE.MINER || role === NPC_ROLE.COWBOY) {
      gender = genderRoll < 0.72 ? 'masculine' : genderRoll < 0.95 ? 'feminine' : 'androgynous';
    } else {
      gender = genderRoll < 0.62 ? 'masculine' : genderRoll < 0.95 ? 'feminine' : 'androgynous';
    }

    let firstName, surname, fullName;
    if (isNative) {
      firstName = gender === 'feminine' ? pick(r, NATIVE_NAMES_FEM) : pick(r, NATIVE_NAMES_MASC);
      surname = pick(r, NATIVE_CLAN_TITLES);
      fullName = `${firstName} ${surname}`;
    } else {
      firstName =
        gender === 'feminine' ? pick(r, FIRST_NAMES_FEM) :
        gender === 'androgynous' ? pick(r, FIRST_NAMES_NEUTRAL) :
        pick(r, FIRST_NAMES_MASC);
      surname = pick(r, SURNAMES);
      fullName = `${firstName} ${surname}`;
    }

    const job = this._pickJobForRole(r, role, isNative, locationMeta);
    const age = 20 + Math.floor(r() * 38); // 20 .. 57 years old
    const personality = pick(r, PERSONALITIES);

    const profile = {
      id,
      seed: this.registry.seed[id],
      firstName,
      surname,
      fullName,
      gender,
      age,
      isNative,
      job,
      personality,
      homeSlot: Math.floor(r() * 12),
      scheduleOffset: (r() - 0.5) * 0.45, // Staggers wake/work/social times so towns move organically!
      relationships: [] // Array of { targetId, type }
    };

    this.profiles.set(id, profile);
    return profile;
  }

  _pickJobForRole(r, role, isNative, locationMeta) {
    if (isNative) {
      const roll = r();
      if (roll < 0.36) return NPC_JOB.TRIBAL_SCOUT;
      if (roll < 0.66) return NPC_JOB.TRIBAL_HUNTER;
      if (roll < 0.88) return NPC_JOB.TRIBAL_CRAFTER;
      return NPC_JOB.TRIBAL_ELDER;
    }

    const tier = locationMeta?.tier || 'frontier_settlement';
    switch (role) {
      case NPC_ROLE.MARSHAL:
        return NPC_JOB.MARSHAL;
      case NPC_ROLE.ESCORT:
        return r() < 0.62 ? NPC_JOB.CARAVAN_GUARD : NPC_JOB.TEAMSTER;
      case NPC_ROLE.COWBOY:
        return NPC_JOB.COWBOY;
      case NPC_ROLE.MINER:
        return NPC_JOB.MINER;
      case NPC_ROLE.OUTLAW:
        return NPC_JOB.OUTLAW;
      case NPC_ROLE.MERCHANT: {
        const mRoll = r();
        if (tier === 'port_city') {
          if (mRoll < 0.24) return NPC_JOB.BANKER;
          if (mRoll < 0.46) return NPC_JOB.TAILOR;
          if (mRoll < 0.68) return NPC_JOB.BARTENDER;
          return NPC_JOB.MERCHANT;
        }
        if (mRoll < 0.30) return NPC_JOB.TAILOR;
        if (mRoll < 0.58) return NPC_JOB.BARTENDER;
        return NPC_JOB.MERCHANT;
      }
      default: { // SETTLER
        const sRoll = r();
        if (tier === 'port_city') {
          if (sRoll < 0.18) return NPC_JOB.DOCKWORKER;
          if (sRoll < 0.32) return NPC_JOB.FOUNDRY_WORKER;
          if (sRoll < 0.42) return NPC_JOB.BLACKSMITH;
          if (sRoll < 0.50) return NPC_JOB.STABLEHAND;
          if (sRoll < 0.58) return NPC_JOB.STATIONMASTER;
          if (sRoll < 0.68) return NPC_JOB.TEAMSTER;
          return NPC_JOB.HOMESTEADER;
        }
        if (tier === 'railhead_town') {
          if (sRoll < 0.18) return NPC_JOB.STATIONMASTER;
          if (sRoll < 0.32) return NPC_JOB.BLACKSMITH;
          if (sRoll < 0.46) return NPC_JOB.STABLEHAND;
          if (sRoll < 0.60) return NPC_JOB.TEAMSTER;
          return NPC_JOB.HOMESTEADER;
        }
        if (sRoll < 0.20) return NPC_JOB.BLACKSMITH;
        if (sRoll < 0.36) return NPC_JOB.STABLEHAND;
        if (sRoll < 0.52) return NPC_JOB.TEAMSTER;
        return NPC_JOB.HOMESTEADER;
      }
    }
  }

  _link(idA, idB, type) {
    if (idA === idB) return;
    const pA = this.profiles.get(idA);
    const pB = this.profiles.get(idB);
    if (!pA || !pB) return;
    if (pA.relationships.some((rel) => rel.targetId === idB)) return;
    pA.relationships.push({ targetId: idB, type });
    pB.relationships.push({ targetId: idA, type });
  }

  _buildAllProfiles() {
    const locLookup = new Map();
    for (let i = 0; i < this.macroWorld.settlements.length; i++) {
      locLookup.set(i, this.macroWorld.settlements[i]);
    }
    const nativeOffset = this.macroWorld.settlements.length;
    for (let i = 0; i < this.macroWorld.nativeSettlements.length; i++) {
      locLookup.set(nativeOffset + i, this.macroWorld.nativeSettlements[i]);
    }

    for (let id = 0; id < this.registry.poolSize; id++) {
      if (this.registry.role[id] === NPC_ROLE.DORMANT) continue;
      const locMeta = locLookup.get(this.registry.locationIdx[id]) || null;
      this.ensureProfile(id, locMeta);
    }

    // Guarantee each playable/major settlement has key iconic staff (Tailor, Bartender, Marshal, Blacksmith, Banker)
    for (const s of this.macroWorld.settlements) {
      const pool = this.registry.settlementPools.get(s.id);
      if (!pool || pool.length < 5) continue;
      const requiredJobs =
        s.tier === 'port_city'
          ? [NPC_JOB.TAILOR, NPC_JOB.BARTENDER, NPC_JOB.BANKER, NPC_JOB.MARSHAL, NPC_JOB.BLACKSMITH, NPC_JOB.STATIONMASTER, NPC_JOB.DOCKWORKER, NPC_JOB.FOUNDRY_WORKER]
          : s.tier === 'railhead_town'
            ? [NPC_JOB.TAILOR, NPC_JOB.BARTENDER, NPC_JOB.MARSHAL, NPC_JOB.BLACKSMITH, NPC_JOB.STATIONMASTER]
            : [NPC_JOB.TAILOR, NPC_JOB.BARTENDER, NPC_JOB.MARSHAL, NPC_JOB.BLACKSMITH];

      for (let j = 0; j < requiredJobs.length && j < pool.length; j++) {
        const job = requiredJobs[j];
        const hasOne = pool.some((id) => this.profiles.get(id)?.job === job);
        if (!hasOne) {
          const prof = this.profiles.get(pool[j]);
          if (prof) prof.job = job;
        }
      }
    }
  }

  /**
   * Generates organic community bonds inside every town & Native village:
   * - Married couples (share surname + homeSlot!)
   * - Work partners (share same workplace anchor!)
   * - Close friends, siblings & occasional town rivals!
   */
  _buildInitialTownRelationships() {
    const r = this.rng;
    for (const [, pool] of this.registry.settlementPools.entries()) {
      if (!pool || pool.length < 3) continue;

      const unmarried = [...pool];
      // 1. Pair ~32% of town residents into married couples (sharing surname & home!)
      const coupleTarget = Math.floor(pool.length * 0.16);
      for (let c = 0; c < coupleTarget && unmarried.length >= 2; c++) {
        const idxA = Math.floor(r() * unmarried.length);
        const idA = unmarried.splice(idxA, 1)[0];
        const pA = this.profiles.get(idA);
        if (!pA) continue;

        // Prefer someone within ~12 years of age
        let bestIdx = 0;
        let bestAgeDiff = 999;
        for (let k = 0; k < unmarried.length; k++) {
          const pCand = this.profiles.get(unmarried[k]);
          if (!pCand) continue;
          const diff = Math.abs(pCand.age - pA.age);
          if (diff < bestAgeDiff) {
            bestAgeDiff = diff;
            bestIdx = k;
          }
        }
        const idB = unmarried.splice(bestIdx, 1)[0];
        const pB = this.profiles.get(idB);
        if (!pB) continue;

        // Married couple shares household & colonial surname!
        if (!pA.isNative && !pB.isNative) {
          pB.surname = pA.surname;
          pB.fullName = `${pB.firstName} ${pB.surname}`;
        }
        pB.homeSlot = pA.homeSlot;
        this._link(idA, idB, REL_TYPE.MARRIED);
      }

      // 2. Link work partners sharing the same workplace (e.g., Blacksmith + Stablehand, Tavernkeeper + Merchant)
      for (let i = 0; i < pool.length; i++) {
        const pA = this.profiles.get(pool[i]);
        if (!pA) continue;
        const anchorA = NPC_JOB_META[pA.job]?.workAnchor;
        for (let j = i + 1; j < pool.length; j++) {
          const pB = this.profiles.get(pool[j]);
          if (!pB) continue;
          if (NPC_JOB_META[pB.job]?.workAnchor === anchorA && r() < 0.42) {
            this._link(pA.id, pB.id, REL_TYPE.PARTNER);
            break;
          }
        }
      }

      // 3. Friends, siblings & occasional town rivals
      for (let i = 0; i < pool.length; i++) {
        const idA = pool[i];
        const pA = this.profiles.get(idA);
        if (!pA) continue;
        const desiredLinks = 1 + (r() < 0.55 ? 1 : 0);
        for (let t = 0; t < desiredLinks; t++) {
          const idB = pool[Math.floor(r() * pool.length)];
          if (idB === idA) continue;
          const roll = r();
          if (roll < 0.72) {
            this._link(idA, idB, REL_TYPE.FRIEND);
          } else if (roll < 0.86) {
            const pB = this.profiles.get(idB);
            if (pB && !pA.isNative && !pB.isNative && !this.getSpouseId(idB)) {
              pB.surname = pA.surname;
              pB.fullName = `${pB.firstName} ${pB.surname}`;
            }
            this._link(idA, idB, REL_TYPE.SIBLING);
          } else {
            this._link(idA, idB, REL_TYPE.RIVAL);
          }
        }
      }
    }
  }

  /**
   * Builds friendships / partnerships inside newly spawned wilderness groups or steamship batches!
   */
  linkGroupBonds(memberIds, { allowSpouse = false } = {}) {
    if (!memberIds || memberIds.length < 2) return;
    const r = this.rng;
    for (let i = 0; i < memberIds.length; i++) {
      this.ensureProfile(memberIds[i]);
    }
    if (allowSpouse && memberIds.length >= 2 && r() < 0.35) {
      const a = this.profiles.get(memberIds[0]);
      const b = this.profiles.get(memberIds[1]);
      if (a && b && !this.getSpouseId(a.id) && !this.getSpouseId(b.id)) {
        if (!a.isNative && !b.isNative) {
          b.surname = a.surname;
          b.fullName = `${b.firstName} ${b.surname}`;
        }
        b.homeSlot = a.homeSlot;
        this._link(a.id, b.id, REL_TYPE.MARRIED);
      }
    }
    for (let i = 0; i < memberIds.length - 1; i++) {
      this._link(memberIds[i], memberIds[i + 1], r() < 0.55 ? REL_TYPE.PARTNER : REL_TYPE.FRIEND);
    }
  }

  getProfile(id) {
    return this.ensureProfile(id);
  }

  getSpouseId(id) {
    const p = this.profiles.get(id);
    if (!p) return -1;
    const rel = p.relationships.find((x) => x.type === REL_TYPE.MARRIED);
    return rel ? rel.targetId : -1;
  }

  getFriendlyCompanionIds(id) {
    const p = this.profiles.get(id);
    if (!p) return [];
    return p.relationships
      .filter((x) => x.type === REL_TYPE.MARRIED || x.type === REL_TYPE.FRIEND || x.type === REL_TYPE.PARTNER || x.type === REL_TYPE.SIBLING)
      .map((x) => x.targetId);
  }

  formatRelationshipsText(id) {
    const p = this.profiles.get(id);
    if (!p || p.relationships.length === 0) return 'Lone traveler — no local kin';
    const parts = [];
    for (let i = 0; i < Math.min(3, p.relationships.length); i++) {
      const rel = p.relationships[i];
      const other = this.profiles.get(rel.targetId);
      if (!other) continue;
      parts.push(`${REL_LABELS[rel.type] || 'Knows'} ${other.fullName}`);
    }
    return parts.join(' · ') || 'Lone traveler';
  }

  /**
   * Generates a vivid, context-aware 1865 spoken greeting referencing the NPC's job,
   * spouse/friend/rival, time of day, or a live recent frontier chronicle event!
   */
  generateDialogueLine(id, { timeHours = 12, activityLabel = '', group = null, recentEvents = [] } = {}) {
    const p = this.ensureProfile(id);
    const r = createSeededRng(((p.seed ^ Math.floor(timeHours * 10)) + 97) >>> 0);

    // 1. Roaming group context line (caravan, Native patrol, cowboys, miner, marshal, outlaw)
    if (group) {
      if (group.kind === 'caravan') {
        return `"Long miles ahead on the ${group.name} run. Keep your powder dry and your axles greased, traveler."`;
      }
      if (group.kind === 'native_patrol') {
        return `"We watch these lands for our people. Walk in peace and the trails will be kind to you."`;
      }
      if (group.kind === 'cowboys') {
        return `"Easy now—don't spook the herd. We've been pushing these longhorns since first light."`;
      }
      if (group.kind === 'miner') {
        return `"Color in the creek beds up west, friend, if a body's got the grit to pan cold water all day."`;
      }
      if (group.kind === 'marshal_posse') {
        return `"Roads have been restless lately. Keep an eye out for hard-riding bands off the badlands."`;
      }
      if (group.kind === 'outlaw_band') {
        return `"Keep moving, stranger. Ain't nothing out here worth getting yourself killed over."`;
      }
    }

    // 2. Occasionally mention a REAL recent frontier world-sim event (rumors & steamships!)
    if (recentEvents.length > 0 && r() < 0.30) {
      const ev = recentEvents[Math.floor(r() * Math.min(4, recentEvents.length))];
      if (ev && ev.kind !== 'system') {
        return `"Heard the latest word? ${ev.text}"`;
      }
    }

    // 3. Mention spouse, partner, friend, or rival organically!
    if (p.relationships.length > 0 && r() < 0.38) {
      const rel = p.relationships[Math.floor(r() * p.relationships.length)];
      const other = this.profiles.get(rel.targetId);
      if (other) {
        if (rel.type === REL_TYPE.MARRIED) {
          return `"Me and ${other.firstName} have half a mind to pack a wagon west come spring—if the trails hold."`;
        }
        if (rel.type === REL_TYPE.PARTNER) {
          return `"${other.fullName} and I keep this whole outfit running. Honest work beats sitting idle."`;
        }
        if (rel.type === REL_TYPE.FRIEND) {
          return `"If you see ${other.firstName} down by the tavern tonight, tell 'em the first round's on me."`;
        }
        if (rel.type === REL_TYPE.SIBLING) {
          return `"My kin ${other.firstName} always says the West makes a new person out of you—or buries the old one."`;
        }
        if (rel.type === REL_TYPE.RIVAL) {
          return `"Don't pay any mind to ${other.fullName}. Folk round here know whose word holds weight."`;
        }
      }
    }

    // 4. Job & time-of-day atmospheric lines
    const isNight = timeHours >= 20.5 || timeHours < 5.5;
    const isEvening = timeHours >= 17.5 && timeHours < 20.5;
    if (isNight) {
      if (p.job === NPC_JOB.MARSHAL) return `"Quiet night so far. Best stay near the streetlamps if you're walking after curfew."`;
      if (p.job === NPC_JOB.BARTENDER) return `"Lantern's still lit and the kettle's warm. Rest your boots before heading back out."`;
      return `"Late hour to be wandering the streets, friend. Frontier gets mighty dark past the edge of town."`;
    }
    if (isEvening) {
      return `"Good day's work behind us. Nothing beats the warm lamps coming on at dusk."`;
    }

    const jobLines = {
      [NPC_JOB.TAILOR]: `"Step inside the shop anytime—good wool and a sturdy hat save lives out on the plains."`,
      [NPC_JOB.BARTENDER]: `"Half the rumors from here to Scarlet Gorge cross my bar before sundown."`,
      [NPC_JOB.BANKER]: `"Gold dust from Silverpeak or eastern banknotes—every ounce weighs true on our scales."`,
      [NPC_JOB.MARSHAL]: `"Keep your iron holstered in town and we'll get along just fine, traveler."`,
      [NPC_JOB.BLACKSMITH]: `"Iron tires, horse shoes, broken axles—bring 'em here before you try crossing the mesas."`,
      [NPC_JOB.STABLEHAND]: `"Treat your horse right and hitch 'em solid; a good mount's worth more than a pouch of gold."`,
      [NPC_JOB.STATIONMASTER]: `"Surveyors have the western rail grade mapped out, though laying all that iron will take time."`,
      [NPC_JOB.DOCKWORKER]: `"Another Atlantic steamer's due in soon. Half the East wants a fresh start out west."`,
      [NPC_JOB.FOUNDRY_WORKER]: `"Furnaces run hot from dawn till dusk—forging wheel bands and rail spikes for the frontier."`,
      [NPC_JOB.MERCHANT]: `"Supplies cost twice as much once you pass Hollowbrook. Stock up while you're east."`,
      [NPC_JOB.CARAVAN_GUARD]: `"Wagon trains always need sharp eyes. Outlaws won't touch a crew that looks ready to fight."`,
      [NPC_JOB.TEAMSTER]: `"A heavy Prairie Schooner takes a steady pair of horses and patience on the river grades."`,
      [NPC_JOB.TRIBAL_SCOUT]: `"The wind carries riders' dust miles before you see them. Watch the horizon."`,
      [NPC_JOB.TRIBAL_ELDER]: `"Many wagons roll west each season. Those who respect the land endure."`
    };
    return jobLines[p.job] || `"Fine day on the frontier, traveler. ${activityLabel ? `Just ${activityLabel.toLowerCase()}.` : 'Safe trails ahead.'}"`;
  }
}
