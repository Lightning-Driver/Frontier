// Context-Driven 1865 Frontier NPC Dialogue & Choice Engine (Option A)
// Zero-latency, specificity-scored beat assembly driven by:
// - Who is talking (NPC job, personality, nerve, wealth, combat, relationships)
// - Who they are talking to (player visible outfit, mask, drawn weapon, wounds, memory/trust)
// - Current situation (holdup, weapon out, post-gunfight, tavern, shop, trail, night)
// - Conversation goal & dynamic player choices with real gameplay consequences.

import { NPC_FACTION, NPC_ROLE } from './npcRegistry.js';
import { NPC_JOB, NPC_JOB_META, REL_TYPE } from './npcSocial.js';
import { GROUP_KIND } from './npcWorldSim.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function pickWeightedTop(candidates, memoryStore, npcId) {
  if (!candidates.length) return null;

  // Prefer rules not recently used by this NPC; fall back gracefully if all were used
  let pool = candidates.filter((c) => !memoryStore?.hasRecentlyUsedRule(npcId, c.id));
  if (!pool.length) pool = candidates;

  let maxScore = -Infinity;
  for (let i = 0; i < pool.length; i++) {
    if (pool[i].score > maxScore) maxScore = pool[i].score;
  }

  // Allow slight variety among top-scoring candidates within 1.5 points of the best match
  const top = pool.filter((c) => c.score >= maxScore - 1.5);
  const chosen = top[Math.floor(Math.random() * top.length)];
  if (chosen && memoryStore) {
    memoryStore.rememberRule(npcId, chosen.id);
  }
  return chosen;
}

function resolveRelationships(profile, social) {
  const out = {
    all: [],
    spouse: null,
    partner: null,
    friend: null,
    sibling: null,
    rival: null
  };
  if (!profile?.relationships || !social) return out;
  for (let i = 0; i < profile.relationships.length; i++) {
    const rel = profile.relationships[i];
    const other = social.profiles?.get(rel.targetId);
    if (!other) continue;
    const item = {
      type: rel.type,
      targetId: other.id,
      firstName: other.firstName,
      fullName: other.fullName,
      job: other.job,
      jobLabel: NPC_JOB_META[other.job]?.label || 'Townsfolk'
    };
    out.all.push(item);
    if (rel.type === REL_TYPE.MARRIED && !out.spouse) out.spouse = item;
    else if (rel.type === REL_TYPE.PARTNER && !out.partner) out.partner = item;
    else if (rel.type === REL_TYPE.FRIEND && !out.friend) out.friend = item;
    else if (rel.type === REL_TYPE.SIBLING && !out.sibling) out.sibling = item;
    else if (rel.type === REL_TYPE.RIVAL && !out.rival) out.rival = item;
  }
  return out;
}

function isArmedNpc(ent, profile, registry) {
  if (!profile) return false;
  const role = registry ? registry.role[profile.id] : NPC_ROLE.SETTLER;
  const combatStat = registry ? registry.combat[profile.id] : 30;
  return (
    ent?.ambushOnly ||
    ent?.group?.kind === GROUP_KIND.OUTLAW ||
    ent?.group?.kind === GROUP_KIND.MARSHAL ||
    ent?.group?.kind === GROUP_KIND.NATIVE_PATROL ||
    profile.job === NPC_JOB.MARSHAL ||
    profile.job === NPC_JOB.CARAVAN_GUARD ||
    profile.job === NPC_JOB.OUTLAW ||
    profile.job === NPC_JOB.TRIBAL_SCOUT ||
    profile.job === NPC_JOB.TRIBAL_HUNTER ||
    role === NPC_ROLE.MARSHAL ||
    role === NPC_ROLE.ESCORT ||
    role === NPC_ROLE.OUTLAW ||
    combatStat >= 62
  );
}

export function inferSituation({ ent, profile, player, mem, memoryStore, timeHours, nowSec }) {
  const pos = ent ? { x: ent.x, z: ent.z } : null;
  const recentGunfight = Boolean(
    ent?.combatState === 'fleeing' ||
    memoryStore?.isNearRecentGunfight(pos, nowSec, 75, 72)
  );

  if (player.weaponDrawn) {
    if (player.isAiming || player.isMasked || mem.tension >= 35 || mem.sawPlayerCrime) {
      return 'holdup';
    }
    // Out on the wilderness trail (or guarding a caravan), carrying a lowered gun is normal!
    if (ent?.group) {
      return 'trail_encounter';
    }
    return 'weapon_out';
  }
  if (recentGunfight) return 'post_gunfight';
  if (ent?.group) return 'trail_encounter';
  if (timeHours >= 20.5 || timeHours < 5.5) return 'night_street';

  const act = (ent?.activityLabel || '').toLowerCase();
  if (profile.job === NPC_JOB.BARTENDER || act.includes('tavern') || act.includes('saloon') || act.includes('drink')) {
    return 'tavern';
  }
  if (
    profile.job === NPC_JOB.TAILOR ||
    profile.job === NPC_JOB.MERCHANT ||
    profile.job === NPC_JOB.BLACKSMITH ||
    profile.job === NPC_JOB.BANKER
  ) {
    return 'shop';
  }
  return 'town_casual';
}

export function computeMood(ctx) {
  const { npc, mem, situation } = ctx;
  if (ctx.ent?.combatState === 'hostile') return { label: 'Hostile', tone: 'danger' };
  if (situation === 'standoff') {
    return { label: 'Standoff', tone: 'danger' };
  }
  if (situation === 'holdup') {
    return npc.nerve < 48
      ? { label: 'Rattled', tone: 'warn' }
      : { label: 'Defiant', tone: 'danger' };
  }
  if (situation === 'weapon_out') {
    return { label: 'On Edge', tone: 'warn' };
  }
  if (situation === 'post_gunfight') {
    return npc.nerve < 50
      ? { label: 'Shaken', tone: 'warn' }
      : { label: 'Alert', tone: 'warn' };
  }
  if (mem.sawPlayerCrime || ctx.witnessMatch) {
    return { label: 'Suspicious', tone: 'danger' };
  }
  if (mem.trust <= -20 || mem.tension >= 45) return { label: 'Wary', tone: 'warn' };
  if (mem.trust >= 22) return { label: 'Friendly', tone: 'good' };
  if (mem.trust >= 8) return { label: 'Warm', tone: 'good' };
  if (npc.personality === 'Gruff' || npc.personality === 'Cautious') return { label: 'Guarded', tone: 'neutral' };
  if (npc.personality === 'Weary') return { label: 'Weary', tone: 'neutral' };
  return { label: 'Steady', tone: 'neutral' };
}

export function buildDialogueContext({
  ent,
  npcSim,
  memoryStore,
  playerVisible,
  lighting,
  nowSec
}) {
  const profile = ent.profile;
  const registry = npcSim?.registry;
  const social = npcSim?.social;
  const id = profile.id;
  const mem = memoryStore.refresh(id, nowSec, profile);
  const timeHours = lighting ? lighting.timeHours : 12;

  const locationName = ent.group ? ent.group.name : (ent.locationMeta?.name || 'The Frontier');
  const jobMeta = NPC_JOB_META[profile.job] || { label: 'Frontier Traveler' };
  const relationships = resolveRelationships(profile, social);

  const nerve = registry && id < registry.poolSize ? registry.nerve[id] : 52;
  const wealth = registry && id < registry.poolSize ? registry.wealth[id] : 40;
  const combat = registry && id < registry.poolSize ? registry.combat[id] : 38;
  const faction = registry && id < registry.poolSize ? registry.faction[id] : NPC_FACTION.COLONIAL;

  const npc = {
    id,
    firstName: profile.firstName,
    fullName: profile.fullName,
    age: profile.age,
    job: profile.job,
    jobLabel: jobMeta.label,
    personality: profile.personality,
    isNative: Boolean(profile.isNative),
    faction,
    nerve,
    wealth,
    combat,
    isArmed: isArmedNpc(ent, profile, registry),
    relationships,
    locationName,
    activityLabel: ent.activityLabel || 'Passing through',
    group: ent.group || null
  };

  const situation = inferSituation({
    ent,
    profile,
    player: playerVisible,
    mem,
    memoryStore,
    timeHours,
    nowSec
  });

  const settlementId = ent.locationMeta?.id || null;
  const groupId = ent.group?.id ?? -1;
  const simDays = npcSim?.simDays || 1.0;

  const appearanceChange = memoryStore.detectAppearanceChange(id, playerVisible);
  const witnessEval = memoryStore.evaluateWitnessMatch({
    settlementId,
    locationName,
    groupId,
    playerVisible,
    simDays
  });
  const witnessMatch = witnessEval ? witnessEval.report : null;
  const localWitnessReports = memoryStore.getReportsKnownAt({
    settlementId,
    locationName,
    groupId,
    simDays
  });

  // Physically carried regional news ONLY (never magically telegraphed across 40 km!)
  const carriedEvents = ent.group
    ? (npcSim?.getKnownEventsForGroup?.(groupId) || [])
    : (npcSim?.getKnownEventsForSettlement?.(settlementId) || []);
  const recentEvents = carriedEvents.filter((ev) => ev && ev.kind !== 'system');
  const unsharedEvent = memoryStore.getUnsharedEvent(id, recentEvents);
  const elapsedSinceTalk = mem.lastSpokenSec > -900 ? Math.max(0, nowSec - mem.lastSpokenSec) : 9999;
  const returningSoon = mem.timesSpoken > 0 && elapsedSinceTalk < 55;
  const coreTopicsExhausted =
    mem.askedTopics.has('rapport') &&
    mem.askedTopics.has('work_info') &&
    mem.askedTopics.has('personal') &&
    !unsharedEvent;

  const ctx = {
    ent,
    npc,
    npcSim,
    herdSim: npcSim?.herdSim || null,
    settlementId,
    groupId,
    simDays,
    player: playerVisible,
    mem,
    memoryStore,
    situation,
    appearanceChange,
    witnessMatch,
    witnessEval,
    localWitnessReports,
    recentEvents,
    unsharedEvent,
    returningSoon,
    coreTopicsExhausted,
    backupCount: 0,
    timeHours,
    nowSec
  };
  ctx.mood = computeMood(ctx);
  return ctx;
}

// ============================================================================
// BEAT 1: OPENERS — Situation, Visible Player Traits, Disguises & History
// ============================================================================

const OPENER_RULES = [
  // Holdup / aiming / masked with weapon
  {
    id: 'op_holdup_masked_low_nerve',
    when: (c) => c.situation === 'holdup' && c.player.isMasked && c.npc.nerve < 50,
    score: 16,
    text: () => `Easy—easy! That rag over your face says plenty.`
  },
  {
    id: 'op_holdup_masked_high_nerve',
    when: (c) => c.situation === 'holdup' && c.player.isMasked && c.npc.nerve >= 50,
    score: 16,
    text: (c) =>
      c.npc.job === NPC_JOB.MARSHAL
        ? `Mask up and iron out in my town? You've got real nerve.`
        : `Hiding behind a bandana won't make my hand shake, stranger.`
  },
  {
    id: 'op_holdup_low_nerve',
    when: (c) => c.situation === 'holdup' && c.npc.nerve < 48,
    score: 14,
    text: (c) => `Hold on! Keep that ${c.player.weaponName.toLowerCase()} pointed at the dirt—I don't want trouble.`
  },
  {
    id: 'op_holdup_high_nerve',
    when: (c) => c.situation === 'holdup' && c.npc.nerve >= 48,
    score: 14,
    text: (c) =>
      c.npc.isArmed
        ? `Think twice before you pull that hammer back. You ain't the only one armed here.`
        : `Put that iron down before you do something neither of us walks away from.`
  },
  {
    id: 'op_weapon_out_marshal',
    when: (c) => c.situation === 'weapon_out' && c.npc.job === NPC_JOB.MARSHAL,
    score: 13,
    text: (c) => `Stow that ${c.player.weaponName.toLowerCase()}, traveler. We keep a peaceful street in ${c.npc.locationName}.`
  },
  {
    id: 'op_weapon_out_cautious',
    when: (c) => c.situation === 'weapon_out' && c.npc.nerve < 55,
    score: 11,
    text: () => `You planning to shoot somebody, or did you forget your holster?`
  },
  {
    id: 'op_weapon_out_bold',
    when: (c) => c.situation === 'weapon_out' && c.npc.nerve >= 55,
    score: 11,
    text: () => `Walking around with iron in your fist makes folks mighty twitchy.`
  },

  // Witness recognition & crime memory
  {
    id: 'op_saw_crime_return',
    when: (c) => c.mem.sawPlayerCrime && !c.player.isMasked,
    score: 12,
    text: () => `I remember your face from before. Don't expect a warm welcome from me.`
  },
  {
    id: 'op_witness_match',
    when: (c) => Boolean(c.witnessMatch) && !c.mem.sawPlayerCrime,
    score: 11,
    text: (c) =>
      c.player.hat !== 'none'
        ? `Hold on... folk were describing someone in a ${c.player.hatLabel.toLowerCase()} just like yours.`
        : `Wait a second—you fit the description going around ${c.npc.locationName} lately.`
  },

  // Post-gunfight atmosphere
  {
    id: 'op_post_gunfight_shaken',
    when: (c) => c.situation === 'post_gunfight' && c.npc.nerve < 52,
    score: 11,
    text: () => `Lord above, my ears are still ringing from those shots.`
  },
  {
    id: 'op_post_gunfight_steady',
    when: (c) => c.situation === 'post_gunfight' && c.npc.nerve >= 52,
    score: 11,
    text: () => `Powder smoke hasn't even cleared the street yet.`
  },

  // Player bleeding / badly wounded
  {
    id: 'op_player_bleeding',
    when: (c) => c.player.bleeding || c.player.badlyWounded,
    score: 10,
    text: (c) =>
      c.npc.personality === 'Gruff'
        ? `You're leaking red all over the ground, stranger.`
        : `Good heavens—you're bleeding bad! You shouldn't be standing out here like that.`
  },
  {
    id: 'op_player_wounded',
    when: (c) => c.player.wounded && !c.player.bleeding,
    score: 7.5,
    text: () => `Looks like the trail chewed you up a fair bit.`
  },

  // Appearance changes noticed on returning visits!
  {
    id: 'op_change_unmasked',
    when: (c) => c.appearanceChange === 'unmasked',
    score: 9.5,
    text: () => `At least you took that face mask off this time. Easier to talk to a person I can see.`
  },
  {
    id: 'op_change_masked_up',
    when: (c) => c.appearanceChange === 'masked_up',
    score: 9.5,
    text: () => `Didn't have that bandana pulled up last time we spoke. Expecting dust—or trouble?`
  },
  {
    id: 'op_change_new_hat',
    when: (c) => c.appearanceChange === 'new_hat',
    score: 7.5,
    text: (c) => `New ${c.player.hatLabel.toLowerCase()}, huh? Suits you better than the last one.`
  },

  // First impression reactions to distinctive player clothing / accessories
  {
    id: 'op_masked_peaceful',
    when: (c) => c.player.isMasked,
    score: 9,
    text: () => `Folk wearing a bandana over their mouth in daylight usually have something to hide.`
  },
  {
    id: 'op_eastern_hat',
    when: (c) => c.player.isEasternHat && c.mem.timesSpoken === 0,
    score: 6.5,
    text: (c) => `Mighty fine ${c.player.hatLabel.toLowerCase()} for this dust—fresh off the eastern boat, aren't you?`
  },
  {
    id: 'op_fancy_coat',
    when: (c) => c.player.isFancyCoat && c.mem.timesSpoken === 0,
    score: 6,
    text: (c) => `Not every day someone strolls through here in a ${c.player.coatLabel.toLowerCase()}.`
  },
  {
    id: 'op_eyepatch',
    when: (c) => c.player.hasEyepatch && c.mem.timesSpoken === 0,
    score: 6,
    text: () => `That eyepatch tells me you've already paid your dues out on the frontier.`
  },
  {
    id: 'op_frontier_hat_respect',
    when: (c) => c.player.isFrontierHat && c.mem.timesSpoken === 0 && c.npc.personality === 'Sharp-Eyed',
    score: 5.5,
    text: (c) => `Good ${c.player.hatLabel.toLowerCase()}—keeps the sun off and the rain out.`
  },

  // Returning acquaintance (trust-aware & aware of how recently you just spoke!)
  {
    id: 'op_return_just_spoke_gruff',
    when: (c) => c.returningSoon && (c.npc.personality === 'Gruff' || c.npc.personality === 'Stoic' || c.mem.trust < 0),
    score: 8.5,
    text: () => `We just spoke a minute ago. You forget something?`
  },
  {
    id: 'op_return_just_spoke_warm',
    when: (c) => c.returningSoon && c.mem.trust >= 10,
    score: 8.5,
    text: () => `Back so soon, friend? Ain't much changed since you stepped away.`
  },
  {
    id: 'op_return_just_spoke_neutral',
    when: (c) => c.returningSoon,
    score: 8.2,
    text: () => `Still hovering around here, traveler?`
  },
  {
    id: 'op_return_after_standoff',
    when: (c) => c.mem.standoffCount > 0 && !c.player.weaponDrawn,
    score: 9.2,
    text: () => `Good—your iron's put away this time. Don't pull a stunt like earlier again.`
  },
  {
    id: 'op_return_caught_up',
    when: (c) => c.coreTopicsExhausted && c.mem.timesSpoken > 0,
    score: 7.2,
    text: () => `Not much left to tell you right now, traveler.`
  },
  {
    id: 'op_return_friendly',
    when: (c) => c.mem.timesSpoken > 0 && c.mem.trust >= 15,
    score: 6.5,
    text: () => `Good to see a familiar face again, friend.`
  },
  {
    id: 'op_return_wary',
    when: (c) => c.mem.timesSpoken > 0 && c.mem.trust <= -12,
    score: 6.5,
    text: () => `You again. Make it quick—I've got work to tend to.`
  },
  {
    id: 'op_return_neutral',
    when: (c) => c.mem.timesSpoken > 0,
    score: 5,
    text: () => `Back around this way again, traveler?`
  },

  // Trail group / Native / Night / Personality fallbacks
  {
    id: 'op_trail_native',
    when: (c) => c.npc.isNative,
    score: 5,
    text: () => `You walk on old hunting grounds, stranger.`
  },
  {
    id: 'op_night_watch',
    when: (c) => c.situation === 'night_street',
    score: 5,
    text: () => `Late hour to be out past the lamplight.`
  },
  {
    id: 'op_warm_greet',
    when: (c) => c.npc.personality === 'Warm' || c.npc.personality === 'Optimistic',
    score: 3.5,
    text: () => `Afternoon, traveler—always nice to see someone new come down the road.`
  },
  {
    id: 'op_gruff_greet',
    when: (c) => c.npc.personality === 'Gruff' || c.npc.personality === 'Stoic',
    score: 3.5,
    text: () => `Speak your piece, stranger.`
  },
  {
    id: 'op_weary_greet',
    when: (c) => c.npc.personality === 'Weary',
    score: 3.5,
    text: () => `Long day already, and the sun's barely halfway across the ridge.`
  },
  {
    id: 'op_default_greet',
    when: () => true,
    score: 1,
    text: () => `Easy there, traveler.`
  }
];

// ============================================================================
// BEAT 2: CORE — Topic, Goal, Job, Relationships & Live Frontier Events
// ============================================================================

const CORE_RULES = {
  opening: [
    {
      id: 'core_open_holdup_fold',
      when: (c) => c.situation === 'holdup' && c.npc.nerve < 48,
      score: 15,
      text: (c) =>
        c.npc.relationships.spouse
          ? `Say what you want and leave me and ${c.npc.relationships.spouse.firstName} in one piece.`
          : `Tell me what you're after—ain't nobody needs to get buried today.`
    },
    {
      id: 'core_open_holdup_stand',
      when: (c) => c.situation === 'holdup' && c.npc.nerve >= 48,
      score: 15,
      text: () => `Are you sure you want to start this here? Lower that weapon and we can talk like civilized folk.`
    },
    {
      id: 'core_open_weapon_out',
      when: (c) => c.situation === 'weapon_out',
      score: 12,
      text: () => `Holster your piece if you just came to talk.`
    },
    {
      id: 'core_open_post_gunfight',
      when: (c) => c.situation === 'post_gunfight',
      score: 10,
      text: (c) =>
        c.npc.job === NPC_JOB.MARSHAL
          ? `Tell me straight—did you see who fired first?`
          : `Folks are locking their shutters up and down ${c.npc.locationName}. What's going on out there?`
    },
    {
      id: 'core_open_bleeding',
      when: (c) => c.player.bleeding || c.player.badlyWounded,
      score: 9,
      text: () => `You need clean linen and rest before the frontier claims another soul.`
    },
    {
      id: 'core_open_trail_caravan',
      when: (c) => c.npc.group?.kind === GROUP_KIND.CARAVAN,
      score: 8,
      text: (c) => `We're rolling heavy with the ${c.npc.locationName} train—keeping eyes sharp for ambushers on the bends.`
    },
    {
      id: 'core_open_trail_cowboys',
      when: (c) => c.npc.group?.kind === GROUP_KIND.COWBOYS,
      score: 8,
      text: () => `Been pushing cattle since dawn. Keep your distance so you don't spook the steers.`
    },
    {
      id: 'core_open_trail_miner',
      when: (c) => c.npc.group?.kind === GROUP_KIND.MINER,
      score: 8,
      text: () => `Nothing out here but cold creek gravel and the hope of seeing yellow flash in the pan.`
    },
    {
      id: 'core_open_trail_outlaw',
      when: (c) => c.npc.group?.kind === GROUP_KIND.OUTLAW,
      score: 8,
      text: () => `You wandered onto the wrong stretch of trail, friend. Choose your next words real careful.`
    },
    {
      id: 'core_open_trail_native',
      when: (c) => c.npc.group?.kind === GROUP_KIND.NATIVE_PATROL || c.npc.isNative,
      score: 7.5,
      text: () => `Speak plainly—do you come to trade, or just passing through the valley?`
    },
    {
      id: 'core_open_tavern',
      when: (c) => c.situation === 'tavern',
      score: 6.5,
      text: () => `Pull up a chair if you've got silver—or ears if you're hunting frontier word.`
    },
    {
      id: 'core_open_shop_tailor',
      when: (c) => c.npc.job === NPC_JOB.TAILOR,
      score: 6.5,
      text: () => `A sturdy coat keeps the mountain chill off—and a new hat's saved more than one drifter from being recognized.`
    },
    {
      id: 'core_open_shop_merchant',
      when: (c) => c.npc.job === NPC_JOB.MERCHANT,
      score: 6.5,
      text: () => `Canteens, salt pork, iron pans, cartridges—everything costs double once you cross the western ridges.`
    },
    {
      id: 'core_open_marshal',
      when: (c) => c.npc.job === NPC_JOB.MARSHAL,
      score: 6,
      text: (c) => `I keep the peace in ${c.npc.locationName}. Mind the law and we'll get along fine.`
    },
    {
      id: 'core_open_blacksmith',
      when: (c) => c.npc.job === NPC_JOB.BLACKSMITH,
      score: 6,
      text: () => `Bellows are hot and the anvil's ringing. Something you need, or just passing through?`
    },
    {
      id: 'core_open_spouse',
      when: (c) => Boolean(c.npc.relationships.spouse) && c.mem.trust >= 4,
      score: 5,
      text: (c) => `Just taking a breath before heading back to ${c.npc.relationships.spouse.firstName}. What brings you by?`
    },
    {
      id: 'core_open_caught_up',
      when: (c) => c.coreTopicsExhausted || c.returningSoon,
      score: 7.6,
      text: (c) =>
        c.unsharedEvent
          ? `Though actually—word just arrived if you want to hear it.`
          : `I've already told you what I know around ${c.npc.locationName}. Save your boot leather for the frontier.`
    },
    {
      id: 'core_open_default',
      when: () => true,
      score: 1,
      text: (c) => `What can I do for you in ${c.npc.locationName}?`
    }
  ],

  standoff_open: [
    {
      id: 'core_so_marshal_backup',
      when: (c) => c.npc.job === NPC_JOB.MARSHAL && c.backupCount > 0,
      score: 12,
      text: (c) =>
        `Hold it right there, stranger! You've got ${c.backupCount + 1} guns aimed your way—are you sure you want to start a shootout in ${c.npc.locationName}? Holster that ${c.player.weaponName.toLowerCase()} now!`
    },
    {
      id: 'core_so_marshal_solo',
      when: (c) => c.npc.job === NPC_JOB.MARSHAL,
      score: 11,
      text: (c) =>
        `Easy now! Think real hard before you pull iron in the middle of ${c.npc.locationName}. Put it back in the leather and nobody has to bleed.`
    },
    {
      id: 'core_so_backup',
      when: (c) => c.backupCount > 0,
      score: 10,
      text: (c) =>
        `Whoa—stop right where you are! Half this street carries iron and ${c.backupCount} more have you covered. You sure about this, stranger?`
    },
    {
      id: 'core_so_solo',
      when: () => true,
      score: 6,
      text: (c) =>
        `Hold on there! You walk into ${c.npc.locationName} waving a ${c.player.weaponName.toLowerCase()}, you're going to start a gunfight. Put it away!`
    }
  ],

  standoff_explain: [
    {
      id: 'core_so_exp_ok',
      when: (c) => !c.player.isAiming && c.mem.trust >= -10,
      score: 7,
      text: () => `I don't care what spooked you on the trail—you've got a few seconds to stow that steel before we open fire.`
    },
    {
      id: 'core_so_exp_hard',
      when: () => true,
      score: 4,
      text: () => `Save your breath and drop the muzzle! Last warning, stranger!`
    }
  ],

  standoff_escalate: [
    {
      id: 'core_so_esc_group',
      when: (c) => c.backupCount > 0,
      score: 9,
      text: () => `You asked for it! Take 'em down, boys—open fire!`
    },
    {
      id: 'core_so_esc_solo',
      when: () => true,
      score: 5,
      text: () => `Alright then—draw and die, stranger!`
    }
  ],

  standoff_calm: [
    {
      id: 'core_so_calm_group',
      when: (c) => c.backupCount > 0,
      score: 8,
      text: () => `Smartest choice you've made all day. Stand down, folks—keep your eyes open though.`
    },
    {
      id: 'core_so_calm_solo',
      when: () => true,
      score: 5,
      text: () => `Smart choice. Keep it holstered while you're on our streets.`
    }
  ],

  check_in: [
    {
      id: 'core_chk_1',
      when: () => true,
      score: 4,
      text: (c) => `Same old dust and chores in ${c.npc.locationName}. Come back if real news rides into town.`
    },
    {
      id: 'core_chk_2',
      when: () => true,
      score: 4,
      text: () => `Nothing new yet, friend. Try the tavern or ride out west if you're itching for excitement.`
    }
  ],

  rapport: [
    {
      id: 'core_rap_high_trust',
      when: (c) => c.mem.trust >= 18,
      score: 7,
      text: (c) =>
        c.npc.relationships.friend
          ? `Appreciate the courtesy. You remind me a bit of my friend ${c.npc.relationships.friend.firstName}—plain-spoken and steady.`
          : `Good manners go a long way out here. Folks in ${c.npc.locationName} remember who treats 'em decent.`
    },
    {
      id: 'core_rap_gruff',
      when: (c) => c.npc.personality === 'Gruff' || c.npc.personality === 'Stoic',
      score: 5,
      text: () => `Hmph. Fair enough. Beats half the loudmouths riding off the steamer lately.`
    },
    {
      id: 'core_rap_native',
      when: (c) => c.npc.isNative,
      score: 6,
      text: () => `Respect is rare among newcomers from the east. Walk steady and you will find few enemies here.`
    },
    {
      id: 'core_rap_warm',
      when: () => true,
      score: 2,
      text: (c) => `Glad to hear it, traveler. Life in ${c.npc.locationName} is hard enough without strangers making it harder.`
    }
  ],

  rumor: [
    {
      id: 'core_rumor_live_event',
      when: (c) => Boolean(c.unsharedEvent),
      score: 10,
      text: (c) => {
        c.memoryStore.markEventShared(c.npc.id, c.unsharedEvent.text);
        return `Word just came down the trail: ${c.unsharedEvent.text}`;
      }
    },
    {
      id: 'core_rumor_witness',
      when: (c) => (c.localWitnessReports?.length || 0) > 0 && !c.mem.askedTopics.has('rumor_witness'),
      score: 8.5,
      text: (c) => {
        c.memoryStore.markTopicDiscussed(c.npc.id, 'rumor_witness');
        const rep = c.localWitnessReports[0];
        return `Word just reached ${c.npc.locationName} about ${rep.crimeLabel} over in ${rep.locationName}—witnesses described ${rep.description}. Folks are watching coats, hats, and faces real close.`;
      }
    },
    {
      id: 'core_rumor_rival',
      when: (c) => Boolean(c.npc.relationships.rival) && !c.mem.askedTopics.has('rumor_rival'),
      score: 7,
      text: (c) => {
        c.memoryStore.markTopicDiscussed(c.npc.id, 'rumor_rival');
        return `If you hear ${c.npc.relationships.rival.fullName} spinning yarns around town, don't buy half of it. They talk big and fold quick.`;
      }
    },
    {
      id: 'core_rumor_gold',
      when: (c) => (c.npc.job === NPC_JOB.MINER || c.npc.job === NPC_JOB.BANKER || c.npc.job === NPC_JOB.BARTENDER) && !c.mem.askedTopics.has('rumor_gold'),
      score: 6,
      text: (c) => {
        c.memoryStore.markTopicDiscussed(c.npc.id, 'rumor_gold');
        return `Prospectors swear the shallow gravel bends west of Hollowbrook still show real color—if you bring an iron gold pan and keep an eye on the hills.`;
      }
    },
    {
      id: 'core_rumor_outlaws',
      when: (c) => !c.mem.askedTopics.has('rumor_outlaws'),
      score: 3,
      text: (c) => {
        c.memoryStore.markTopicDiscussed(c.npc.id, 'rumor_outlaws');
        return `Riders from the red canyons have been shadowing lone wagons at dusk. Watch the horizon for dust clouds before riding into a draw.`;
      }
    },
    {
      id: 'core_rumor_dry',
      when: () => true,
      score: 1,
      text: () => `That's all the news I've heard so far—check back when another caravan or steamer rolls in.`
    }
  ],

  work_info: [
    {
      id: 'core_work_tailor',
      when: (c) => c.npc.job === NPC_JOB.TAILOR,
      score: 8,
      text: () => `Need warmer wool for the high country—or a quieter hat so folk forget your face? My shelves are stocked.`
    },
    {
      id: 'core_work_merchant',
      when: (c) => c.npc.job === NPC_JOB.MERCHANT,
      score: 8,
      text: () => `Before you ride west, pack a canteen, dry rations, a holster if you carry steel, and a gold pan if you want honest coin.`
    },
    {
      id: 'core_work_marshal',
      when: (c) => c.npc.job === NPC_JOB.MARSHAL,
      score: 8,
      text: () => `Outlaw bands hit lone travelers past the tree line. Keep your rifle loaded, use boulders for cover, and don't let anyone flank you.`
    },
    {
      id: 'core_work_bartender',
      when: (c) => c.npc.job === NPC_JOB.BARTENDER,
      score: 8,
      text: () => `Coffee's bitter, stew's hot, and every drifter between Port Merrick and Scarlet Gorge eventually talks too much right here.`
    },
    {
      id: 'core_work_stable',
      when: (c) => c.npc.job === NPC_JOB.STABLEHAND || c.npc.job === NPC_JOB.TEAMSTER,
      score: 8,
      text: () => `A horse can carry saddle packs when your own pockets fill up—and hitching 'em to a buckboard lets you haul a whole camp west.`
    },
    {
      id: 'core_work_miner',
      when: (c) => c.npc.job === NPC_JOB.MINER || c.npc.job === NPC_JOB.BANKER,
      score: 8,
      text: () => `Gold dust pays clean in any town. Follow the creek shallows, watch your body heat in cold water, and bank your earnings before nightfall.`
    },
    {
      id: 'core_work_default',
      when: () => true,
      score: 2,
      text: (c) => `Honest living out here means panning the creeks, hauling supplies west, or trading smart before your rations run dry in ${c.npc.locationName}.`
    }
  ],

  personal: [
    {
      id: 'core_pers_spouse',
      when: (c) => Boolean(c.npc.relationships.spouse),
      score: 7.5,
      text: (c) => `Me and ${c.npc.relationships.spouse.firstName} came out here looking for quiet ground. Some days ${c.npc.locationName} feels like home; other days the wind won't stop howling.`
    },
    {
      id: 'core_pers_partner',
      when: (c) => Boolean(c.npc.relationships.partner),
      score: 6.5,
      text: (c) => `${c.npc.relationships.partner.fullName} and I split the hard work every day. Out here, a partner you can trust is worth more than a pouch of nuggets.`
    },
    {
      id: 'core_pers_sibling',
      when: (c) => Boolean(c.npc.relationships.sibling),
      score: 6.5,
      text: (c) => `My kin ${c.npc.relationships.sibling.firstName} keeps talking about riding all the way to Silverpeak. I tell 'em the winter up there breaks tougher folks than us.`
    },
    {
      id: 'core_pers_loner',
      when: () => true,
      score: 2,
      text: (c) => `Been working as a ${c.npc.jobLabel.toLowerCase()} long enough to stop asking what tomorrow brings. Keep a warm fire and good boots—that's enough.`
    }
  ],

  deescalate: [
    {
      id: 'core_deesc_holstered',
      when: (c) => c.npc.nerve >= 50,
      score: 7,
      text: () => `Smart choice. Keep your steel in the leather and we won't have a problem.`
    },
    {
      id: 'core_deesc_relieved',
      when: () => true,
      score: 4,
      text: () => `Alright... alright. My heart's still pounding, stranger, don't wave a gun like that again.`
    }
  ],

  bluff_weapon: [
    {
      id: 'core_bluff_ok',
      when: (c) => c.npc.nerve < 65 && c.mem.trust >= -10,
      score: 6,
      text: () => `Road trouble or not, put it away while you're standing nose-to-nose with me.`
    },
    {
      id: 'core_bluff_skeptic',
      when: () => true,
      score: 3,
      text: () => `I wasn't born yesterday. Stow that iron before someone decides to draw first.`
    }
  ],

  intimidate_fold: [
    {
      id: 'core_intim_fold',
      when: () => true,
      score: 5,
      text: () => `Fine—take it easy! I ain't getting in your way. Just leave me be.`
    }
  ],

  intimidate_defy: [
    {
      id: 'core_intim_defy_marshal',
      when: (c) => c.npc.job === NPC_JOB.MARSHAL || c.npc.isArmed,
      score: 8,
      text: () => `Big talk for a drifter. You just picked the wrong person to push—draw if you've got the nerve!`
    },
    {
      id: 'core_intim_defy',
      when: () => true,
      score: 4,
      text: () => `You don't scare me! Get out of my sight before I call half the street down on you.`
    }
  ],

  rob_fold: [
    {
      id: 'core_rob_fold',
      when: () => true,
      score: 6,
      text: (c) => `Here—take what's in my pocket! Just don't shoot! I'm getting out of here!`
    }
  ],

  rob_defy: [
    {
      id: 'core_rob_defy',
      when: () => true,
      score: 6,
      text: () => `Try and take a single cent off me and you'll eat lead, highwayman!`
    }
  ],

  tip_round: [
    {
      id: 'core_tip_thanks',
      when: () => true,
      score: 5,
      text: (c) =>
        c.npc.job === NPC_JOB.BARTENDER
          ? `Much obliged—a generous traveler's rare enough to remember. Anything you hear here, you didn't hear from me.`
          : `Well I'll be—much obliged, friend! That buys a warm supper tonight. I owe you an honest word.`
    }
  ],

  help_wounded: [
    {
      id: 'core_help_free',
      when: (c) => c.mem.trust >= 12 || c.npc.personality === 'Warm',
      score: 7,
      text: () => `Hold still—let me wrap that with clean cloth and get some water down you. No charge, just don't die on my doorstep.`
    },
    {
      id: 'core_help_paid',
      when: () => true,
      score: 4,
      text: () => `Clean linen and boiled water ain't free out here, but I'll patch you up tight enough to keep riding.`
    }
  ],

  farewell: [
    {
      id: 'core_bye_warm',
      when: (c) => c.mem.trust >= 12,
      score: 6,
      text: () => `Watch the ridgelines out there, friend. Hope our trails cross again.`
    },
    {
      id: 'core_bye_cold',
      when: (c) => c.mem.trust <= -12 || c.mem.tension >= 35,
      score: 6,
      text: () => `Keep moving. Best for both of us.`
    },
    {
      id: 'core_bye_default',
      when: () => true,
      score: 2,
      text: () => `Safe trails ahead, traveler.`
    }
  ]
};

// ============================================================================
// BEAT 3: CLOSERS — Subtle Personality & Nerve Flavor (Used Selectively)
// ============================================================================

const CLOSER_RULES = [
  {
    id: 'cl_sharp_eyed',
    when: (c) => c.npc.personality === 'Sharp-Eyed' && c.situation !== 'holdup',
    score: 5,
    text: () => `Nothing slips past folks who keep their eyes open.`
  },
  {
    id: 'cl_cautious',
    when: (c) => c.npc.personality === 'Cautious' && c.mem.trust < 15,
    score: 5,
    text: () => `I don't trust easy out here, nothing personal.`
  },
  {
    id: 'cl_weary',
    when: (c) => c.npc.personality === 'Weary' && c.situation !== 'holdup',
    score: 5,
    text: () => `Still got three hours of chores left before dark.`
  },
  {
    id: 'cl_boisterous',
    when: (c) => c.npc.personality === 'Boisterous' && c.mem.trust >= 0 && c.situation !== 'holdup',
    score: 5,
    text: () => `Ha! That's the frontier for you!`
  },
  {
    id: 'cl_steadfast',
    when: (c) => c.npc.personality === 'Steadfast' && c.npc.nerve >= 55,
    score: 4,
    text: () => `Stand your ground and the West respects you.`
  }
];

function assembleSpeech(ctx, topic = 'opening', { includeOpener = false, includeCloser = true } = {}) {
  const parts = [];

  if (includeOpener) {
    const validOpeners = OPENER_RULES.filter((r) => r.when(ctx));
    const opener = pickWeightedTop(validOpeners, ctx.memoryStore, ctx.npc.id);
    if (opener) parts.push(opener.text(ctx));
  }

  const topicPool = CORE_RULES[topic] || CORE_RULES.opening;
  const validCores = topicPool.filter((r) => r.when(ctx));
  const core = pickWeightedTop(validCores, ctx.memoryStore, ctx.npc.id);
  if (core) parts.push(core.text(ctx));

  // Add personality closer selectively (~55% chance on opening/normal replies) so rhythm feels natural
  if (includeCloser && topic !== 'farewell' && topic !== 'rob_fold' && topic !== 'rob_defy' && Math.random() < 0.55) {
    const validClosers = CLOSER_RULES.filter((r) => r.when(ctx));
    const closer = pickWeightedTop(validClosers, ctx.memoryStore, ctx.npc.id);
    if (closer) parts.push(closer.text(ctx));
  }

  return `"${parts.join(' ')}"`;
}

// ============================================================================
// CONTEXTUAL PLAYER CHOICES (Always 2–4 crisp options for [1]–[4] or click)
// ============================================================================

function buildChoices(ctx, session) {
  const choices = [];
  const { npc, player, mem, situation, nowSec } = ctx;
  const askedNow = session.askedTopics;
  const askedEver = mem.askedTopics;

  // --- 0. NPC-Initiated Standoff Branch (Marshal Wanted Confrontation OR Drawn Gun Warning) ---
  if (session.isStandoff || situation === 'standoff') {
    if (session.isWantedConfrontation) {
      const bounty = Math.max(5, Math.round(session.bounty || 25));
      const canPay = player.cash + 0.001 >= bounty;
      choices.push({
        id: 'wanted_pay_bounty',
        label: `"Easy, Marshal—here's $${bounty} to settle the warrant and clear my name."`,
        tag: `Pay $${bounty}`,
        tone: 'good',
        disabled: !canPay,
        disabledReason: !canPay ? `Need $${bounty}` : ''
      });
      if (!askedNow.has('wanted_bluff')) {
        const matchPct = Math.round((session.witnessMatch?.confidence || 0.7) * 100);
        choices.push({
          id: 'wanted_bluff',
          label: '"You\'ve got the wrong traveler—look closer at me, Marshal!"',
          tag: matchPct < 70 ? 'Bluff (Good Odds)' : 'Bluff (Risky)',
          tone: 'neutral'
        });
      }
      choices.push({
        id: 'standoff_escalate',
        label: '"You ain\'t taking me in—draw if you\'ve got the nerve!"',
        tag: 'Fight!',
        tone: 'danger'
      });
      return choices.slice(0, 4);
    }

    choices.push({
      id: 'standoff_stand_down',
      label: 'Holster your weapon — "Easy! I\'m putting it away."',
      tag: 'Stand Down',
      tone: 'good'
    });
    if (!askedNow.has('standoff_explain')) {
      choices.push({
        id: 'standoff_explain',
        label: '"Hold your fire—just checking my piece, no trouble."',
        tag: 'Buy Time',
        tone: 'neutral'
      });
    }
    choices.push({
      id: 'standoff_escalate',
      label: '"Step aside or start shooting."',
      tag: 'Fight!',
      tone: 'danger'
    });
    return choices.slice(0, 4);
  }

  // --- 0b. Live Holdup Victim Branch (Hands Up & Nervous!) ---
  if (ctx.ent?.combatState === 'held_up') {
    if (!ctx.ent.heldUpRobbed) {
      choices.push({
        id: 'holdup_demand_cash',
        label: '"Empty your pockets—slow! Don\'t reach for iron!"',
        tag: 'Demand Cash',
        tone: 'danger'
      });
    }
    choices.push({
      id: 'holdup_release',
      label: '"Keep your hands where I see \'em and get moving."',
      tag: 'Release',
      tone: 'warn'
    });
    choices.push({
      id: 'deescalate',
      label: 'Holster your firearm and back away.',
      tag: 'Holster',
      tone: 'good'
    });
    return choices.slice(0, 4);
  }

  // --- A. Tense / Weapon-Drawn Branch (Close-range confrontation) ---
  if (situation === 'holdup' || situation === 'weapon_out') {
    choices.push({
      id: 'deescalate',
      label: 'Holster your weapon — "Easy, no trouble here."',
      tag: 'Stand Down',
      tone: 'good'
    });
    if (!askedNow.has('bluff_weapon')) {
      choices.push({
        id: 'bluff_weapon',
        label: '"Keep calm—heard trouble out on the trail."',
        tag: 'Explain',
        tone: 'neutral'
      });
    }
    if (!mem.robbedByPlayer) {
      choices.push({
        id: 'rob',
        label: '"Empty your pockets—slow and quiet."',
        tag: 'Holdup',
        tone: 'danger'
      });
    }
    choices.push({
      id: 'leave',
      label: 'Back away slowly.',
      tag: 'Leave',
      tone: 'muted'
    });
    return choices.slice(0, 4);
  }

  // --- A2. Caravan & Merchant Convoy Employment & Scheduled Departures (Guard / Driver / Tag Along) ---
  if (ctx.ent?.group?.kind === GROUP_KIND.CARAVAN || ctx.ent?.group?.kind === GROUP_KIND.MERCHANT) {
    const grp = ctx.ent.group;
    const depNote = grp.mode === 'staging' && grp.departClockLabel ? ` (Departs ${grp.departClockLabel})` : '';
    if (!grp.playerContractRole) {
      choices.push({
        id: 'join_caravan_guard',
        label: `"Hire me as a Guard${depNote}—got rations and a rifle I can borrow?"`,
        tag: 'Guard · Gun + Pay',
        tone: 'good'
      });
      choices.push({
        id: 'join_caravan_driver',
        label: `"I can handle the reins and drive the wagon${depNote}."`,
        tag: 'Driver · Rations + Pay',
        tone: 'good'
      });
      choices.push({
        id: 'join_caravan_passenger',
        label: `"Mind if I tag along in the wagon bed or ride beside you?"`,
        tag: 'Tag Along · Rations',
        tone: 'neutral'
      });
      choices.push({
        id: 'leave',
        label: '"Maybe another time. Safe trails."',
        tag: 'Leave',
        tone: 'muted'
      });
      return choices.slice(0, 4);
    } else if (grp.mode === 'staging') {
      choices.push({
        id: 'depart_caravan_now',
        label: `"I'm ready early—let's roll out now instead of waiting for ${grp.departClockLabel || 'departure'}!"`,
        tag: 'Roll Out Now',
        tone: 'good'
      });
    }
  }

  // --- A2b. Player's Own Hired Cowboy Crew (Leadership & Prestige-Aware Dialogue!) ---
  if (ctx.ent?.mode === 'player_crew' && ctx.herdSim) {
    choices.push({
      id: 'crew_flank',
      label: '"Ride flank and keep the bunch moving."',
      tag: 'Order · Flank',
      tone: 'good'
    });
    choices.push({
      id: 'crew_stay',
      label: '"Circle \'em right here and let \'em graze."',
      tag: 'Order · Stay',
      tone: 'neutral'
    });
    choices.push({
      id: 'crew_dismiss',
      label: '"We\'re square—you can ride on back to town."',
      tag: 'Dismiss Hand',
      tone: 'warn'
    });
    choices.push({
      id: 'leave',
      label: '"Keep your eyes sharp for strays and rustlers."',
      tag: 'Leave',
      tone: 'muted'
    });
    return choices.slice(0, 4);
  }

  // --- A2c. NPC Cowboy Cattle Drive (Sign On as Hired Hand under their Trail Boss!) ---
  if (ctx.ent?.group?.kind === GROUP_KIND.COWBOYS && ctx.herdSim) {
    const grp = ctx.ent.group;
    const isJoined = ctx.herdSim.joinedNpcDriveGroupId === grp.id;
    const prestige = player.droverPrestige ?? 10;
    const payEst = prestige >= 50 ? 38 : prestige >= 25 ? 30 : 24;
    if (!isJoined) {
      choices.push({
        id: 'join_cattle_drive',
        label: prestige >= 50
          ? `"Need an experienced hand on the wing for this drive? (~$${payEst})"`
          : `"Looking for an extra rider to flank your herd? (~$${payEst})"`,
        tag: `Ride Flank · $${payEst}`,
        tone: 'good'
      });
    } else {
      choices.push({
        id: 'leave_cattle_drive',
        label: '"I\'m splitting off from your drive here."',
        tag: 'Leave Drive',
        tone: 'warn'
      });
    }
  }

  // --- A2d. Ranch / Stockyard Cattle Drive Contracts & Selling Your Branded Herd ---
  if (
    !ctx.ent?.group &&
    ctx.herdSim &&
    (ctx.settlementId === 'broken_spur_ranch' || ctx.settlementId === 'prairie_crossing' || ctx.settlementId === 'redwater_junction')
  ) {
    const pCount = ctx.herdSim.getPlayerHerdCount();
    if (pCount > 0 && !askedNow.has('sell_player_herd')) {
      choices.push({
        id: 'sell_player_herd',
        label: `"Ready to tally and sell my ${pCount} branded Longhorns at the stockyard pens."`,
        tag: `Sell ${pCount} Head`,
        tone: 'good'
      });
    }
    if (
      (ctx.settlementId === 'broken_spur_ranch' || ctx.settlementId === 'prairie_crossing') &&
      (npc.job === NPC_JOB.COWBOY || npc.job === NPC_JOB.MERCHANT || npc.job === NPC_JOB.STABLEHAND || npc.job === NPC_JOB.BARTENDER) &&
      !askedNow.has('accept_cattle_drive') &&
      choices.length < 2
    ) {
      choices.push({
        id: 'accept_cattle_drive',
        label: '"Got a cattle drive contract heading up the plains to Redwater Stockyards?"',
        tag: 'Cattle Drive · Big Pay',
        tone: 'good'
      });
    }
  }

  // --- A2e. Hire ANY Free NPC as a Cowboy (Town OR Trail, unless holding a shop/official/gang job!) ---
  if (ctx.herdSim && !askedNow.has('hire_cowboy') && choices.length < 3) {
    const hireInfo = ctx.herdSim.canHireNpcAsCowboy(npc.id, { droverPrestige: player.droverPrestige ?? 10 });
    if (hireInfo.ok) {
      const canAfford = player.cash >= hireInfo.wage;
      const toughLabel = hireInfo.nerve >= 68 ? 'Tough' : hireInfo.nerve >= 46 ? 'Steady' : 'Green';
      choices.push({
        id: 'hire_cowboy',
        label: `"Looking for riding work? I'll pay $${hireInfo.wage} to ride flank on my cattle outfit."`,
        tag: `Hire Cowboy · -$${hireInfo.wage} (${toughLabel})`,
        tone: 'good',
        disabled: !canAfford,
        disabledReason: !canAfford ? `Need $${hireInfo.wage}` : ''
      });
    }
  }

  // --- A3. Beginner Town Courier Dispatch & Merchant Freight Haul (with Wagon Downpayment option!) ---
  if (
    !ctx.ent?.group &&
    (npc.job === NPC_JOB.MERCHANT || npc.job === NPC_JOB.BANKER || npc.job === NPC_JOB.BARTENDER) &&
    !askedNow.has('accept_courier') &&
    choices.length < 2
  ) {
    if (npc.job === NPC_JOB.MERCHANT) {
      choices.push({
        id: 'accept_freight',
        label: '"Got wagon freight needing hauled to a nearby town?"',
        tag: 'Freight Haul',
        tone: 'good'
      });
      if (player.cash < 14) {
        choices.push({
          id: 'accept_freight_advance',
          label: '"I\'ll haul your freight—can you advance $14 so I can rent a wagon at the stable?"',
          tag: 'Freight + $14 Advance',
          tone: 'good'
        });
      }
    } else {
      choices.push({
        id: 'accept_courier',
        label: '"Got any courier dispatches or parcels needing delivery to a nearby town?"',
        tag: 'Courier Work',
        tone: 'good'
      });
    }
  }

  // --- B. Emergency Medical Help when bleeding or badly wounded (with 180s cooldown) ---
  const aidReady = nowSec - mem.lastAidSec > 180;
  if ((player.bleeding || player.wounded) && aidReady && !askedNow.has('help_wounded')) {
    const freeHelp = mem.trust >= 12 || npc.personality === 'Warm';
    const cost = freeHelp ? 0 : 3;
    const canAfford = player.cash >= cost;
    choices.push({
      id: 'help_wounded',
      label: freeHelp
        ? '"I\'m hurt bad—can you spare a clean rag and water?"'
        : `"I'm hurt—here's $${cost} for clean bandages and water."`,
      tag: freeHelp ? 'Aid' : `Aid · -$${cost}`,
      tone: 'good',
      disabled: !canAfford,
      disabledReason: !canAfford ? `Need $${cost}` : ''
    });
  }

  // --- C. Rumor / Frontier Word (only offered if NPC has unshared carried event OR local witness gossip) ---
  const hasFreshRumor =
    Boolean(ctx.unsharedEvent) ||
    ((ctx.localWitnessReports?.length || 0) > 0 && !askedEver.has('rumor_witness')) ||
    (Boolean(npc.relationships.rival) && !askedEver.has('rumor_rival')) ||
    !askedEver.has('rumor_base');
  if (hasFreshRumor && !askedNow.has('rumor')) {
    choices.push({
      id: 'rumor',
      label: situation === 'post_gunfight'
        ? '"What happened here? Who started the shooting?"'
        : ctx.unsharedEvent
          ? '"Heard any fresh word from the frontier?"'
          : '"Heard any word from the trails or around town?"',
      tag: ctx.unsharedEvent ? 'New Word' : 'Rumor',
      tone: 'neutral'
    });
  }

  // --- D. Job / Town Advice (persistent — once asked, won't repeat on revisit!) ---
  if (!askedEver.has('work_info') && choices.length < 3) {
    const workPromptByJob = {
      [NPC_JOB.TAILOR]: '"What kind of gear or disguise holds up out west?"',
      [NPC_JOB.MERCHANT]: '"What supplies should I pack before riding west?"',
      [NPC_JOB.MARSHAL]: '"How dangerous are the roads past town?"',
      [NPC_JOB.BARTENDER]: '"What\'s the talk across the bar lately?"',
      [NPC_JOB.MINER]: '"Any tips for panning gold in these creeks?"'
    };
    choices.push({
      id: 'work_info',
      label: workPromptByJob[npc.job] || `"How's work as a ${npc.jobLabel.toLowerCase()} in ${npc.locationName}?"`,
      tag: 'Ask Advice',
      tone: 'neutral'
    });
  }

  // --- E. Friendly Rapport, Personal Kin, or One-Time Tip ($2 with 180s cooldown) ---
  if (!askedEver.has('rapport') && choices.length < 3) {
    choices.push({
      id: 'rapport',
      label: mem.trust < 0
        ? '"Didn\'t mean to put you on edge. Just passing through."'
        : '"Appreciate you taking a moment. Rough country out here."',
      tag: 'Friendly',
      tone: 'good'
    });
  } else if (!askedEver.has('personal') && choices.length < 3) {
    choices.push({
      id: 'personal',
      label: npc.relationships.spouse
        ? `"How are you and ${npc.relationships.spouse.firstName} holding up out here?"`
        : `"You been in ${npc.locationName} long?"`,
      tag: 'Personal',
      tone: 'neutral'
    });
  } else if (nowSec - mem.lastTipSec > 180 && player.cash >= 2 && choices.length < 3) {
    choices.push({
      id: 'tip_round',
      label: npc.job === NPC_JOB.BARTENDER
        ? '"Keep $2 on the bar for the trouble."'
        : '"Here\'s $2—buy yourself a warm meal tonight."',
      tag: 'Tip · -$2',
      tone: 'good'
    });
  }

  // --- F. If already caught up on normal topics, offer quick check-in once per chat ---
  if (choices.length === 0 && !askedNow.has('check_in')) {
    choices.push({
      id: 'check_in',
      label: '"Anything change around here since we last talked?"',
      tag: 'Check In',
      tone: 'neutral'
    });
  }

  // --- G. Outlaw / Hardball option if space allows (not repeatable within same chat) ---
  if (!askedNow.has('intimidate') && choices.length < 3) {
    choices.push({
      id: 'intimidate',
      label: '"Drop the small talk. Watch your tone with me."',
      tag: 'Press',
      tone: 'danger'
    });
  }

  // Always offer a crisp exit option as the last choice
  choices.push({
    id: 'leave',
    label: '"I\'ll let you get back to it."',
    tag: 'Leave',
    tone: 'muted'
  });

  return choices.slice(0, 4);
}

// ============================================================================
// PUBLIC SESSION API: startNpcDialogue, startNpcStandoffDialogue & selectNpcDialogueChoice
// ============================================================================

export function startNpcDialogue({
  ent,
  npcSim,
  memoryStore,
  playerVisible,
  lighting,
  nowSec
}) {
  const ctx = buildDialogueContext({
    ent,
    npcSim,
    memoryStore,
    playerVisible,
    lighting,
    nowSec
  });

  // Weapon out raises NPC tension immediately
  if (ctx.situation === 'holdup') {
    memoryStore.adjustTension(ctx.npc.id, 32, ent.profile);
  } else if (ctx.situation === 'weapon_out') {
    memoryStore.adjustTension(ctx.npc.id, 14, ent.profile);
  }

  const speech = assembleSpeech(ctx, 'opening', {
    includeOpener: true,
    includeCloser: !ctx.returningSoon
  });

  // Record this encounter in persistent memory AFTER evaluating appearance changes & returningSoon
  memoryStore.recordInteraction(ctx.npc.id, {
    nowSec,
    situation: ctx.situation,
    playerVisible,
    profile: ent.profile
  });

  const session = {
    ent,
    npcId: ctx.npc.id,
    ctx,
    isStandoff: false,
    backupCount: 0,
    turn: 1,
    askedTopics: new Set(),
    ended: false,
    speech,
    outcomeText: '',
    outcomeTone: 'neutral',
    choices: []
  };
  session.choices = buildChoices(ctx, session);
  return session;
}

/**
 * Starts an NPC-initiated standoff conversation from a distance (10–25m) when the
 * player brandishes a firearm near armed townsfolk / Marshals / guards.
 */
export function startNpcStandoffDialogue({
  ent,
  backupCount = 0,
  isWantedConfrontation = false,
  witnessMatch = null,
  bounty = 0,
  npcSim,
  memoryStore,
  playerVisible,
  lighting,
  nowSec
}) {
  const ctx = buildDialogueContext({
    ent,
    npcSim,
    memoryStore,
    playerVisible,
    lighting,
    nowSec
  });
  ctx.situation = 'standoff';
  ctx.backupCount = backupCount;
  ctx.mood = computeMood(ctx);

  memoryStore.recordStandoff(ctx.npc.id, nowSec);
  let speech = '';
  if (isWantedConfrontation && witnessMatch?.report) {
    const rep = witnessMatch.report;
    const matchedList = (witnessMatch.matchedTraits || []).slice(0, 3).join(', ');
    speech =
      `"Hold right there! Word reached ${ctx.npc.locationName} about ${rep.crimeLabel} in ${rep.locationName}—and you match the description` +
      `${matchedList ? ` (${matchedList})` : ''}. Settle the $${Math.max(5, Math.round(bounty || rep.bounty))} warrant or answer to the law!"`;
  } else {
    speech = assembleSpeech(ctx, 'standoff_open', { includeOpener: false, includeCloser: false });
  }

  const session = {
    ent,
    npcId: ctx.npc.id,
    ctx,
    isStandoff: true,
    isWantedConfrontation: Boolean(isWantedConfrontation),
    witnessMatch: witnessMatch || null,
    bounty: bounty || witnessMatch?.report?.bounty || 25,
    backupCount,
    turn: 1,
    askedTopics: new Set(),
    ended: false,
    speech,
    outcomeText: isWantedConfrontation
      ? `Wanted Match (${Math.round((witnessMatch?.confidence || 0.7) * 100)}%) · Bounty $${Math.max(5, Math.round(bounty || 25))}`
      : (backupCount > 0 ? `${backupCount + 1} armed locals have you covered` : 'Armed local has you covered'),
    outcomeTone: 'danger',
    choices: []
  };
  session.choices = buildChoices(ctx, session);
  return session;
}

export function selectNpcDialogueChoice(session, choiceIndex, {
  npcSim,
  memoryStore,
  playerVisible,
  lighting,
  nowSec
}) {
  if (!session || session.ended) return null;
  const choice = session.choices[choiceIndex];
  if (!choice || choice.disabled) return null;

  const ent = session.ent;
  const ctx = buildDialogueContext({
    ent,
    npcSim,
    memoryStore,
    playerVisible,
    lighting,
    nowSec
  });
  if (session.isStandoff) {
    ctx.situation = 'standoff';
    ctx.backupCount = session.backupCount || 0;
  }
  session.ctx = ctx;
  session.turn += 1;
  session.askedTopics.add(choice.id);

  const effects = {
    holsterWeapon: false,
    cashDelta: 0,
    healAmount: 0,
    stopBleeding: false,
    thirstDelta: 0,
    npcAction: null,
    standoffAction: null // 'stand_down' | 'buy_time' | 'escalate'
  };

  let speech = '';
  let outcomeText = '';
  let outcomeTone = 'neutral';
  let ended = false;

  switch (choice.id) {
    case 'wanted_pay_bounty': {
      const bounty = Math.max(5, Math.round(session.bounty || 25));
      if (ctx.player.cash + 0.001 >= bounty) {
        effects.cashDelta = -bounty;
        effects.holsterWeapon = true;
        effects.standoffAction = 'paid_bounty';
        memoryStore.clearBountiesAt({ settlementId: ctx.settlementId, locationName: ctx.npc.locationName });
        memoryStore.adjustTension(ctx.npc.id, -50, ent.profile);
        speech = `"Coin's counted and your warrant is cleared in ${ctx.npc.locationName}. Keep your nose clean from here on out."`;
        outcomeText = `Paid $${bounty} bounty · Warrant cleared!`;
        outcomeTone = 'good';
        ended = true;
      }
      break;
    }

    case 'wanted_bluff': {
      const conf = session.witnessMatch?.confidence ?? 0.72;
      if (conf < 0.72) {
        effects.standoffAction = 'bluffed';
        memoryStore.adjustTension(ctx.npc.id, -25, ent.profile);
        speech = `"Hmm... maybe the witness got the coat or jaw wrong after all. Move along—but I'm keeping my eye on you."`;
        outcomeText = 'Disguise held up! Marshal let you go.';
        outcomeTone = 'good';
        ended = true;
      } else {
        effects.standoffAction = 'buy_time';
        speech = `"Don't play me for a fool—every detail matches what the witnesses gave us! Pay up or draw!"`;
        outcomeText = 'Bluff failed — your look matches too closely!';
        outcomeTone = 'danger';
      }
      break;
    }

    case 'holdup_demand_cash': {
      const loot = clamp(Math.round(3 + (ctx.npc.wealth / 100) * 11), 3, 15);
      ent.heldUpRobbed = true;
      ctx.mem.robbedByPlayer = true;
      effects.cashDelta = loot;
      speech = `"Don't shoot! Here—take the $${loot}, it's every coin I've got on me! Just keep that barrel steady!"`;
      outcomeText = `Collected $${loot} at gunpoint · Victim still has hands up`;
      outcomeTone = 'warn';
      break;
    }

    case 'holdup_release': {
      effects.npcAction = 'flee';
      speech = `"I'm going—I'm going! Don't shoot me in the back!"`;
      outcomeText = 'Victim released — watch out if they run to tell the Marshal!';
      outcomeTone = 'warn';
      ended = true;
      break;
    }

    case 'standoff_stand_down': {
      effects.holsterWeapon = true;
      effects.standoffAction = 'stand_down';
      memoryStore.adjustTension(ctx.npc.id, -35, ent.profile);
      memoryStore.adjustTrust(ctx.npc.id, 3, ent.profile);
      ctx.situation = 'town_casual';
      ctx.mood = computeMood(ctx);
      speech = assembleSpeech(ctx, 'standoff_calm', { includeOpener: false, includeCloser: false });
      outcomeText = 'Weapon holstered · Standoff defused';
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'standoff_explain': {
      effects.standoffAction = 'buy_time';
      memoryStore.adjustTension(ctx.npc.id, -8, ent.profile);
      speech = assembleSpeech(ctx, 'standoff_explain', { includeOpener: false, includeCloser: false });
      outcomeText = 'Bought a few seconds — stow your weapon!';
      outcomeTone = 'warn';
      break;
    }

    case 'standoff_escalate': {
      effects.standoffAction = 'escalate';
      memoryStore.adjustTrust(ctx.npc.id, -30, ent.profile);
      memoryStore.adjustTension(ctx.npc.id, 40, ent.profile);
      speech = assembleSpeech(ctx, 'standoff_escalate', { includeOpener: false, includeCloser: false });
      outcomeText = ctx.backupCount > 0 ? `${ctx.backupCount + 1} gunfighters opening fire!` : 'Gunfight started!';
      outcomeTone = 'danger';
      ended = true;
      break;
    }

    case 'deescalate': {
      effects.holsterWeapon = true;
      memoryStore.adjustTension(ctx.npc.id, -38, ent.profile);
      memoryStore.adjustTrust(ctx.npc.id, 4, ent.profile);
      ctx.player = { ...ctx.player, weaponDrawn: false, isAiming: false };
      ctx.situation = ent.group ? 'trail_encounter' : 'town_casual';
      ctx.mood = computeMood(ctx);
      speech = assembleSpeech(ctx, 'deescalate', { includeOpener: false, includeCloser: false });
      outcomeText = 'Weapon holstered · Tension eased';
      outcomeTone = 'good';
      break;
    }

    case 'bluff_weapon': {
      memoryStore.adjustTension(ctx.npc.id, -10, ent.profile);
      speech = assembleSpeech(ctx, 'bluff_weapon', { includeOpener: false, includeCloser: false });
      outcomeText = 'NPC remains cautious';
      outcomeTone = 'warn';
      break;
    }

    case 'rob': {
      const playerMenace =
        50 +
        (ctx.player.isAiming ? 18 : 0) +
        (ctx.player.isMasked ? 12 : 0) +
        (ctx.player.weaponId === 'coach_shotgun' ? 14 : 6);
      const npcResolve = ctx.npc.nerve + (ctx.npc.isArmed ? 22 : 0) + ctx.npc.combat * 0.25;

      memoryStore.recordWitnessCrime(ctx.npc.id, {
        settlementId: ctx.settlementId,
        locationName: ctx.npc.locationName,
        groupId: ctx.groupId,
        x: ent.x,
        z: ent.z,
        playerVisible: ctx.player,
        crime: 'holdup',
        distance: 2.5,
        visibility: 1.0,
        nowSec,
        simDay: ctx.simDays
      });
      ctx.mem.robbedByPlayer = true;

      if (playerMenace >= npcResolve) {
        const loot = clamp(Math.round(2 + (ctx.npc.wealth / 100) * 8), 2, 11);
        effects.cashDelta = loot;
        effects.npcAction = 'flee';
        speech = assembleSpeech(ctx, 'rob_fold', { includeOpener: false, includeCloser: false });
        outcomeText = `Coerced $${loot} · Witnessed crime!`;
        outcomeTone = 'danger';
        ended = true;
      } else {
        effects.npcAction = ctx.npc.isArmed ? 'hostile' : 'flee';
        speech = assembleSpeech(ctx, 'rob_defy', { includeOpener: false, includeCloser: false });
        outcomeText = ctx.npc.isArmed ? 'NPC drew iron — gunfight!' : 'NPC bolted for help!';
        outcomeTone = 'danger';
        ended = true;
      }
      break;
    }

    case 'intimidate': {
      memoryStore.adjustTrust(ctx.npc.id, -14, ent.profile);
      memoryStore.adjustTension(ctx.npc.id, 28, ent.profile);
      const brave = ctx.npc.nerve >= 58 || ctx.npc.isArmed;
      if (brave) {
        speech = assembleSpeech(ctx, 'intimidate_defy', { includeOpener: false, includeCloser: false });
        if (ctx.npc.isArmed && ctx.mem.trust <= -22) {
          effects.npcAction = 'hostile';
          outcomeText = 'Pushed too far — NPC drew iron!';
          ended = true;
        } else {
          outcomeText = 'Trust dropped · NPC stood their ground';
        }
        outcomeTone = 'danger';
      } else {
        speech = assembleSpeech(ctx, 'intimidate_fold', { includeOpener: false, includeCloser: false });
        outcomeText = 'NPC backed down · Trust dropped';
        outcomeTone = 'warn';
      }
      break;
    }

    case 'rapport': {
      memoryStore.markTopicDiscussed(ctx.npc.id, 'rapport');
      const gain = ctx.npc.personality === 'Warm' || ctx.npc.personality === 'Optimistic' ? 10 : 7;
      memoryStore.adjustTrust(ctx.npc.id, gain, ent.profile);
      memoryStore.adjustTension(ctx.npc.id, -15, ent.profile);
      ctx.mood = computeMood(ctx);
      speech = assembleSpeech(ctx, 'rapport', { includeOpener: false, includeCloser: true });
      outcomeText = `Trust +${gain}`;
      outcomeTone = 'good';
      break;
    }

    case 'rumor': {
      ctx.mem.lastRumorSec = nowSec;
      const hadEvent = Boolean(ctx.unsharedEvent);
      speech = assembleSpeech(ctx, 'rumor', { includeOpener: false, includeCloser: false });
      if (!hadEvent) {
        memoryStore.markTopicDiscussed(ctx.npc.id, 'rumor_base');
      }
      memoryStore.adjustTrust(ctx.npc.id, 2, ent.profile);
      outcomeText = hadEvent ? 'Heard fresh frontier news' : 'Heard local word';
      outcomeTone = 'neutral';
      break;
    }

    case 'work_info': {
      memoryStore.markTopicDiscussed(ctx.npc.id, 'work_info');
      memoryStore.adjustTrust(ctx.npc.id, 3, ent.profile);
      speech = assembleSpeech(ctx, 'work_info', { includeOpener: false, includeCloser: false });
      outcomeText = `Local tip from ${ctx.npc.jobLabel}`;
      outcomeTone = 'neutral';
      break;
    }

    case 'personal': {
      memoryStore.markTopicDiscussed(ctx.npc.id, 'personal');
      memoryStore.adjustTrust(ctx.npc.id, 5, ent.profile);
      ctx.mood = computeMood(ctx);
      speech = assembleSpeech(ctx, 'personal', { includeOpener: false, includeCloser: true });
      outcomeText = 'Trust +5';
      outcomeTone = 'good';
      break;
    }

    case 'check_in': {
      speech = assembleSpeech(ctx, 'check_in', { includeOpener: false, includeCloser: false });
      outcomeText = 'All quiet for now';
      outcomeTone = 'neutral';
      break;
    }

    case 'tip_round': {
      if (ctx.player.cash >= 2) {
        effects.cashDelta = -2;
        ctx.mem.tippedPlayerCount += 1;
        ctx.mem.lastTipSec = nowSec;
        memoryStore.adjustTrust(ctx.npc.id, 14, ent.profile);
        memoryStore.adjustTension(ctx.npc.id, -25, ent.profile);
        ctx.mood = computeMood(ctx);
        speech = assembleSpeech(ctx, 'tip_round', { includeOpener: false, includeCloser: false });
        outcomeText = 'Paid $2 · Trust +14';
        outcomeTone = 'good';
      }
      break;
    }

    case 'help_wounded': {
      const freeHelp = ctx.mem.trust >= 12 || ctx.npc.personality === 'Warm';
      const cost = freeHelp ? 0 : 3;
      if (ctx.player.cash >= cost) {
        effects.cashDelta = -cost;
        effects.stopBleeding = true;
        effects.healAmount = 16;
        effects.thirstDelta = 18;
        ctx.mem.helpedPlayerToday = true;
        ctx.mem.lastAidSec = nowSec;
        memoryStore.adjustTrust(ctx.npc.id, 6, ent.profile);
        ctx.mood = computeMood(ctx);
        speech = assembleSpeech(ctx, 'help_wounded', { includeOpener: false, includeCloser: false });
        outcomeText = cost > 0 ? `Paid $${cost} · Patched up (+16 HP)` : 'Patched up for free (+16 HP)';
        outcomeTone = 'good';
      }
      break;
    }

    case 'join_caravan_guard': {
      effects.joinCaravanRole = 'guard';
      memoryStore.adjustTrust(ctx.npc.id, 10, ent.profile);
      const grp = ent.group;
      const sched = grp?.mode === 'staging' && grp.departClockLabel
        ? ` We're scheduled to roll out at ${grp.departClockLabel}${grp.inHurry ? ' (pushing through night!)' : ''}, or give me the word when you're ready.`
        : '';
      const pace = grp?.slowestBreedLabel ? ` Our pace matches our ${grp.slowestBreedLabel.toLowerCase()}.` : '';
      speech = `Glad to have a steady trigger finger! Take these rations and keep your iron handy—nobody out here minds a guard carrying a rifle.${sched}${pace}`;
      outcomeText = 'Hired as Caravan Guard · Rations & Loaner Gear issued';
      outcomeTone = 'good';
      break;
    }

    case 'join_caravan_driver': {
      effects.joinCaravanRole = 'driver';
      memoryStore.adjustTrust(ctx.npc.id, 10, ent.profile);
      const grp = ent.group;
      const sched = grp?.mode === 'staging' && grp.departClockLabel
        ? ` Departure is set for ${grp.departClockLabel}—or climb in and start moving whenever you're ready.`
        : '';
      speech = `You're hired! Grab these trail rations, climb up to the driver's box ([T]), and take the reins—or hop in the bed ([B]) anytime and I'll take back over.${sched}`;
      outcomeText = 'Hired as Wagon Driver · Rations issued';
      outcomeTone = 'good';
      break;
    }

    case 'join_caravan_passenger': {
      effects.joinCaravanRole = 'passenger';
      memoryStore.adjustTrust(ctx.npc.id, 6, ent.profile);
      const grp = ent.group;
      const sched = grp?.mode === 'staging' && grp.departClockLabel
        ? ` We roll out at ${grp.departClockLabel} sharp.`
        : '';
      speech = `Plenty of room in the wagon bed—or ride alongside on your horse. Here's some hardtack for the road.${sched}`;
      outcomeText = 'Joined Caravan · Trail Rations issued';
      outcomeTone = 'good';
      break;
    }

    case 'depart_caravan_now': {
      effects.departCaravanGroupId = ent.group?.id || -1;
      speech = `Alright folks, hitch tight and mount up—we're rolling out! Hop in the wagon ([T]) or ride flank!`;
      outcomeText = 'Caravan departing now!';
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'accept_courier': {
      effects.acceptCourier = true;
      memoryStore.adjustTrust(ctx.npc.id, 5, ent.profile);
      speech = `Much obliged—I've got a sealed dispatch that needs to reach the next town over. Ride straight there and the local clerk will pay you on arrival.`;
      outcomeText = 'Courier Dispatch accepted · Check Map [M]';
      outcomeTone = 'good';
      break;
    }

    case 'accept_freight': {
      effects.acceptFreight = { downpayment: 0 };
      memoryStore.adjustTrust(ctx.npc.id, 6, ent.profile);
      speech = `Good timing! Load up your own wagon—or rent a Buckboard down at the Livery Stables—and haul this shipment to the neighboring town. Full pay awaits on arrival.`;
      outcomeText = 'Merchant Freight contract accepted · Check Map [M]';
      outcomeTone = 'good';
      break;
    }

    case 'accept_freight_advance': {
      effects.acceptFreight = { downpayment: 14 };
      memoryStore.adjustTrust(ctx.npc.id, 4, ent.profile);
      speech = `Fair enough—here's $14 upfront so you can rent a wagon at our Livery Stables. I'll take the $14 out of your final pay when the freight reaches town. Don't run off with my coin!`;
      outcomeText = 'Received $14 Wagon Rental Advance · Freight accepted';
      outcomeTone = 'good';
      break;
    }

    case 'hire_cowboy': {
      effects.hireCowboyNpcId = ctx.npc.id;
      const prestige = ctx.player.droverPrestige ?? 10;
      memoryStore.adjustTrust(ctx.npc.id, 12, ent.profile);
      if (prestige >= 55) {
        speech = `"Heard your name along the plains, Boss—folks say you run a tight herd. Saddle's ready whenever you give the call ([Z] Crew Orders)."`;
      } else if (prestige < 15) {
        speech = `"Coin's good enough for me, greenhorn—just don't pile fifty wild horns on two riders and expect miracles. Give the word with [Z] whenever you want me moving."`;
      } else {
        speech = `"Deal. I'll fetch my horse and ride your wing. Call out orders anytime with [Z]—or point me right at a stray."`;
      }
      outcomeText = `${ctx.npc.fullName} hired to your cowboy crew!`;
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'crew_flank': {
      effects.crewIndividualOrder = { npcId: ctx.npc.id, order: 'flank' };
      speech = `"Got it, Boss—falling out to the flank and keeping the bunch lined out."`;
      outcomeText = `${ctx.npc.firstName} riding flank`;
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'crew_stay': {
      effects.crewIndividualOrder = { npcId: ctx.npc.id, order: 'stay', x: ent.x, z: ent.z };
      speech = `"Easy does it—I'll ride a slow circle here and let 'em graze."`;
      outcomeText = `${ctx.npc.firstName} circling & holding herd`;
      outcomeTone = 'neutral';
      ended = true;
      break;
    }

    case 'crew_dismiss': {
      effects.dismissCowboyNpcId = ctx.npc.id;
      speech = `"Fair enough—appreciate the honest trail work. See you back in town."`;
      outcomeText = `Dismissed ${ctx.npc.fullName}`;
      outcomeTone = 'neutral';
      ended = true;
      break;
    }

    case 'join_cattle_drive': {
      effects.joinNpcCattleDriveGroupId = ent.group?.id ?? -1;
      const prestige = ctx.player.droverPrestige ?? 10;
      speech = prestige >= 50
        ? `"Well I'll be—glad to ride alongside a real drover! Take the outside wing and help keep strays turned toward the railhead. Watch the ridge for rustlers."`
        : `"Alright greenhorn, stay off the herd's heels unless you want a stampede! Ride the flank, watch my lead, and you'll earn your wages."`;
      outcomeText = `Joined ${ent.group?.name || 'Cattle Drive'} as Hired Hand!`;
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'leave_cattle_drive': {
      effects.leaveNpcCattleDrive = true;
      speech = `"Suit yourself—safe riding out on the prairie."`;
      outcomeText = 'Left NPC cattle drive';
      outcomeTone = 'neutral';
      ended = true;
      break;
    }

    case 'accept_cattle_drive': {
      effects.acceptCattleDrive = { originId: ctx.settlementId };
      const prestige = ctx.player.droverPrestige ?? 10;
      speech = prestige >= 45
        ? `"We've got prime Longhorns penned and ready for Redwater Stockyards. You're Trail Boss—take the wide open plains north, keep strays tight, and watch for rustlers. Full railhead price per head delivered!"`
        : `"Got a small herd of Longhorns bound for Redwater Stockyards. Ride behind 'em to push, use [G] to whoop 'em along, and consider hiring a hand or two—too many head for one rider gets messy fast!"`;
      outcomeText = 'Cattle Drive Contract started! Herd assembled outside town.';
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'sell_player_herd': {
      effects.sellPlayerHerdAt = ctx.settlementId;
      speech = `"Fine-looking beeves—let's tally every brand coming through the gate and settle up in hard coin!"`;
      outcomeText = 'Tallying & selling your branded cattle...';
      outcomeTone = 'good';
      ended = true;
      break;
    }

    case 'leave':
    default: {
      speech = assembleSpeech(ctx, 'farewell', { includeOpener: false, includeCloser: false });
      outcomeText = '';
      ended = true;
      break;
    }
  }

  ctx.mood = computeMood(ctx);
  session.speech = speech;
  session.outcomeText = outcomeText;
  session.outcomeTone = outcomeTone;
  session.ended = ended;
  session.choices = ended ? [] : buildChoices(ctx, session);

  return { session, effects };
}
