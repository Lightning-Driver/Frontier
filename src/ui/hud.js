import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { NPC_JOB_META } from '../npc/npcSocial.js';
import { buildPlayerVisibleSnapshot, createNpcMemoryStore } from '../npc/npcMemory.js';
import { selectNpcDialogueChoice, startNpcDialogue, startNpcStandoffDialogue } from '../npc/npcDialogue.js';
import { CREW_ORDER, INDIVIDUAL_ORDER } from '../herds/herdWorldSim.js';
import { createTopoMap } from './topoMap.js';

function getCurrentLocationInfo(pos) {
  const mw = getMacroWorld();

  // 1. Check all Colonial & Frontier Settlements
  for (const s of mw.settlements) {
    if (Math.abs(pos.x - s.x) <= s.radiusX + 18 && Math.abs(pos.z - s.z) <= s.radiusZ + 18) {
      return { title: s.name, subtitle: s.tierLabel, kind: 'settlement' };
    }
  }

  // 2. Check all Native American Villages
  for (const ns of mw.nativeSettlements) {
    if (Math.hypot(pos.x - ns.x, pos.z - ns.z) <= 85) {
      return { title: ns.name, subtitle: `${ns.tribe} · ${ns.tierLabel}`, kind: 'native' };
    }
  }

  // 3. Check all 10 Exploration Wonders
  for (const lm of mw.landmarks) {
    if (Math.hypot(pos.x - lm.x, pos.z - lm.z) <= 180) {
      return { title: lm.name, subtitle: lm.kind, kind: 'wonder' };
    }
  }

  // 4. Check Lakes & Atlantic Harbor
  const lake = mw.queryLake(pos.x, pos.z);
  if (lake && lake.normDist < 1.15) {
    return { title: lake.lake.name, subtitle: lake.lake.kind, kind: 'lake' };
  }
  if (pos.x >= mw.getCoastlineX(pos.z) - 6) {
    return { title: 'Atlantic Coast', subtitle: 'Eastern Seaboard Waters', kind: 'coast' };
  }

  // 5. Fallback to live Biome + Sub-Biome across the entire 40 km x 25 km Frontier
  const info = mw.samplePoint(pos.x, pos.z);
  return { title: info.biome.name, subtitle: info.subBiome.label, kind: 'biome' };
}

export function createHUD(lighting, controller, renderer = null, terrainStreamer = null, npcSim = null, npcHydrator = null) {
  const hudTitle = document.getElementById('hud-title');
  const hudRegion = document.getElementById('hud-region');
  const hudTime = document.getElementById('hud-time');
  const hudMode = document.getElementById('hud-mode');
  const devPanel = document.getElementById('dev-panel');
  const devFps = document.getElementById('dev-fps');
  const devSpeedSlider = document.getElementById('dev-speed');
  const devSpeedVal = document.getElementById('dev-speed-val');
  const devTimeSlider = document.getElementById('dev-time');
  const devTimeVal = document.getElementById('dev-time-val');
  const devCycleSlider = document.getElementById('dev-cyclespeed');
  const devCycleVal = document.getElementById('dev-cyclespeed-val');
  const devPauseBtn = document.getElementById('dev-pause-time');
  const devHitboxesBtn = document.getElementById('dev-hitboxes');
  const devExitBtn = document.getElementById('dev-noclip');
  const devStats = document.getElementById('dev-stats');
  const hitboxLegend = document.getElementById('hitbox-legend');
  const interactionPrompt = document.getElementById('interaction-prompt');
  const interactionKey = document.getElementById('interaction-key');
  const interactionText = document.getElementById('interaction-text');
  const npcCard = document.getElementById('npc-dialogue-card');
  const npcCardName = document.getElementById('npc-card-name');
  const npcCardJob = document.getElementById('npc-card-job');
  const npcCardMood = document.getElementById('npc-card-mood');
  const npcCardMeta = document.getElementById('npc-card-meta');
  const npcStandoffWrap = document.getElementById('npc-standoff-wrap');
  const npcStandoffLabel = document.getElementById('npc-standoff-label');
  const npcStandoffTimer = document.getElementById('npc-standoff-timer');
  const npcStandoffFill = document.getElementById('npc-standoff-fill');
  const npcCardLine = document.getElementById('npc-card-line');
  const npcCardOutcome = document.getElementById('npc-card-outcome');
  const npcCardChoices = document.getElementById('npc-card-choices');
  const npcCardRels = document.getElementById('npc-card-rels');
  const npcCardHint = document.getElementById('npc-card-hint');
  const npcCardDesc = document.getElementById('npc-card-desc');
  const clickOverlay = document.getElementById('click-overlay');
  const crosshair = document.getElementById('crosshair');
  const reticlePill = document.getElementById('reticle-target-pill');
  const crewOrderBar = document.getElementById('crew-order-bar');
  const crewOrderTitle = document.getElementById('crew-order-title');
  const crewOrderSlots = document.getElementById('crew-order-slots');
  const tameMinigame = document.getElementById('tame-minigame');
  const tameTitle = document.getElementById('tame-title');
  const tameProgress = document.getElementById('tame-progress');
  const tameZone = document.getElementById('tame-zone');
  const tameCursor = document.getElementById('tame-cursor');
  const locBanner = document.getElementById('location-banner');
  const locBannerEyebrow = document.getElementById('loc-banner-eyebrow');
  const locBannerTitle = document.getElementById('loc-banner-title');
  const locBannerSub = document.getElementById('loc-banner-sub');
  const f3Panel = document.getElementById('f3-debug-panel');
  const f3Fps = document.getElementById('f3-fps');
  const f3Body = document.getElementById('f3-debug-body');
  const actionBar = document.getElementById('action-progress-bar');
  const actionLabel = document.getElementById('action-progress-label');
  const actionHint = document.getElementById('action-progress-hint');
  const actionFill = document.getElementById('action-progress-fill');
  let f3Visible = false;
  let f3Accum = 0;
  let locBannerTimer = 0;
  let lastBannerTitle = 'Port Merrick';
  const topoMap = createTopoMap(controller, npcSim);

  // Live dialogue & herding dependencies bound from main.js (graceful fallback if unbound)
  const dialogueDeps = {
    characterRig: null,
    survivalState: null,
    combat: null,
    npcMemory: createNpcMemoryStore(),
    herdSim: null,
    herdHydrator: null
  };

  // Zero-pause mounted [Z] Crew Command Bar & 46m reticle look-at targeting state
  let crewBarOpen = false;
  let crewBarTarget = null; // snapshot of reticleTarget when [Z] opened
  let liveReticleTarget = null;
  let reticleScanAccum = 0;

  let activeDialogue = null; // { ent, session, timer }
  let lastDialogueUnlockMs = 0;

  const isDialogueInteractive = () => Boolean(activeDialogue && activeDialogue.session && !activeDialogue.session.ended);

  const updateDialogueHint = () => {
    if (!npcCardHint) return;
    if (!activeDialogue || activeDialogue.session?.ended) {
      npcCardHint.textContent = 'Conversation ended';
      return;
    }
    if (controller.isLocked) {
      npcCardHint.textContent = '[1–4] Reply · [Esc] Unlock mouse to click · Walk away to end';
    } else {
      npcCardHint.textContent = 'Click a reply, press [1–4], or click the world to resume look';
    }
  };

  const closeNpcDialogue = ({ clearTalking = true } = {}) => {
    if (clearTalking && activeDialogue?.ent && npcHydrator) {
      npcHydrator.setTalkingNpc(-1, 0);
    }
    activeDialogue = null;
    document.body.classList.remove('npc-dialogue-active');
    if (npcCard) {
      npcCard.classList.remove('visible');
      npcCard.classList.remove('standoff-mode');
    }
    if (npcStandoffWrap) npcStandoffWrap.classList.remove('visible');
    if (npcCardChoices) npcCardChoices.innerHTML = '';
    if (npcCardOutcome) {
      npcCardOutcome.textContent = '';
      npcCardOutcome.className = 'npc-card-outcome';
    }
  };

  const getPlayerSnapshot = () =>
    buildPlayerVisibleSnapshot({
      characterRig: dialogueDeps.characterRig,
      survivalState: dialogueDeps.survivalState,
      combat: dialogueDeps.combat,
      controller
    });

  const applyDialogueEffects = (ent, effects) => {
    if (!effects) return;
    const sv = dialogueDeps.survivalState;
    if (effects.holsterWeapon) {
      dialogueDeps.combat?.equipWeapon(null);
    }
    if (sv && effects.cashDelta) {
      sv.cash = Math.max(0, Number((sv.cash + effects.cashDelta).toFixed(2)));
      const sign = effects.cashDelta > 0 ? '+' : '-';
      sv.pushToast?.(`${sign}$${Math.abs(effects.cashDelta).toFixed(0)}`, effects.cashDelta > 0 ? 'gold' : 'info');
    }
    if (sv && effects.stopBleeding) {
      sv.bleeding = 0;
    }
    if (sv && effects.healAmount) {
      sv.health = Math.min(sv.maxHealth, sv.health + effects.healAmount);
    }
    if (sv && effects.thirstDelta) {
      sv.thirst = Math.min(100, sv.thirst + effects.thirstDelta);
    }
    if (effects.npcAction && npcHydrator && ent) {
      npcHydrator.setNpcReaction(ent.id, effects.npcAction, controller.position);
    }
    if (effects.standoffAction && npcHydrator) {
      if (effects.standoffAction === 'stand_down') {
        npcHydrator.resolveStandoff('stood_down');
      } else if (effects.standoffAction === 'paid_bounty') {
        npcHydrator.resolveStandoff('paid_bounty');
      } else if (effects.standoffAction === 'bluffed') {
        npcHydrator.resolveStandoff('bluffed');
      } else if (effects.standoffAction === 'buy_time') {
        npcHydrator.extendStandoffPatience(4.5);
      } else if (effects.standoffAction === 'escalate') {
        npcHydrator.resolveStandoff('escalated');
      }
    }
    if (effects.joinCaravanRole && dialogueDeps.contractSystem && ent?.group) {
      dialogueDeps.contractSystem.joinCaravan(ent.group, effects.joinCaravanRole, {
        giverNpcId: ent.id,
        giverName: ent.profile?.fullName || 'Caravan Master'
      });
    }
    if (effects.departCaravanGroupId && npcSim) {
      npcSim.departCaravanNow?.(effects.departCaravanGroupId);
    }
    if (effects.acceptCourier && dialogueDeps.contractSystem && ent) {
      const originId = ent.locationMeta?.id || 'port_merrick';
      const destLoc = dialogueDeps.contractSystem.pickCourierDestination(originId);
      if (destLoc) {
        dialogueDeps.contractSystem.startCourierContract({
          originLoc: ent.locationMeta,
          destLoc,
          giverNpcId: ent.id,
          giverName: ent.profile?.fullName || 'Merchant'
        });
      }
    }
    if (effects.acceptFreight && dialogueDeps.contractSystem && ent) {
      const originId = ent.locationMeta?.id || 'port_merrick';
      const destLoc = dialogueDeps.contractSystem.pickCourierDestination(originId);
      if (destLoc) {
        dialogueDeps.contractSystem.startFreightContract({
          originLoc: ent.locationMeta,
          destLoc,
          giverNpcId: ent.id,
          giverName: ent.profile?.fullName || 'Merchant',
          downpayment: effects.acceptFreight.downpayment || 0
        });
      }
    }
    if (effects.hireCowboyNpcId != null && dialogueDeps.herdSim) {
      const res = dialogueDeps.herdSim.hireCowboy(effects.hireCowboyNpcId, sv);
      if (res.ok) {
        sv?.pushToast?.(`${res.name} joined your cowboy outfit (-$${res.wage}). Press [Z] anytime for crew orders!`, 'good');
      } else if (res.message) {
        sv?.pushToast?.(res.message, 'warn');
      }
    }
    if (effects.crewIndividualOrder && dialogueDeps.herdSim) {
      const ord = effects.crewIndividualOrder;
      if (ord.order === 'flank') {
        dialogueDeps.herdSim.clearIndividualCowboyOrder(ord.npcId);
        dialogueDeps.herdSim.setCrewOrder(CREW_ORDER.FLANK);
      } else if (ord.order === 'stay') {
        dialogueDeps.herdSim.setIndividualCowboyOrder(ord.npcId, {
          order: INDIVIDUAL_ORDER.STAY,
          targetX: ord.x,
          targetZ: ord.z,
          label: 'Circling Here'
        });
      }
    }
    if (effects.dismissCowboyNpcId != null && dialogueDeps.herdSim) {
      dialogueDeps.herdSim.dismissCowboy(effects.dismissCowboyNpcId, controller.position.x, controller.position.z);
      sv?.pushToast?.('Dismissed hired cowboy back to town.', 'info');
    }
    if (effects.joinNpcCattleDriveGroupId != null && dialogueDeps.contractSystem && ent?.group) {
      const res = dialogueDeps.contractSystem.joinNpcCattleDrive(ent.group);
      if (!res?.ok && res?.reason) sv?.pushToast?.(res.reason, 'warn');
    }
    if (effects.leaveNpcCattleDrive && dialogueDeps.contractSystem) {
      dialogueDeps.contractSystem.leaveNpcCattleDrive();
    }
    if (effects.acceptCattleDrive && dialogueDeps.contractSystem) {
      const res = dialogueDeps.contractSystem.startCattleDriveContract({
        originId: effects.acceptCattleDrive.originId || 'broken_spur_ranch',
        destId: 'redwater_junction',
        headCount: 7
      });
      if (!res?.ok && res?.reason) sv?.pushToast?.(res.reason, 'warn');
    }
    if (effects.sellPlayerHerdAt && dialogueDeps.herdSim) {
      const res = dialogueDeps.herdSim.sellPlayerHerdAt(effects.sellPlayerHerdAt, sv);
      if (res.ok) {
        sv?.pushToast?.(`Sold ${res.count} branded Longhorns at ${res.stockyardName} for $${res.payout}!`, 'gold');
      } else if (res.message) {
        sv?.pushToast?.(res.message, 'warn');
      }
    }
  };

  // --- Zero-Pause Mounted Crew Order Bar ([Z] + [1]-[4]) ---
  const renderCrewOrderBar = () => {
    if (!crewOrderBar || !crewOrderSlots || !crewOrderTitle) return;
    if (!crewBarOpen) {
      crewOrderBar.classList.remove('visible');
      return;
    }
    const hs = dialogueDeps.herdSim;
    const crewCount = hs?.hiredCowboyIds?.length || 0;
    const tgt = crewBarTarget;
    let slots = [];
    if (tgt && tgt.kind === 'cowboy') {
      crewOrderTitle.textContent = `Direct Order → ${tgt.title} (Press 1–4 · Z Close)`;
      slots = [
        { k: 1, text: 'Go Ahead (Point)' },
        { k: 2, text: 'Stay & Circle Here' },
        { k: 3, text: 'Fetch Nearest Stray' },
        { k: 4, text: 'Follow Me' }
      ];
    } else if (tgt && tgt.kind === 'animal' && tgt.isStray) {
      crewOrderTitle.textContent = `Targeted Stray → ${tgt.title} (Press 1–4 · Z Close)`;
      slots = [
        { k: 1, text: 'Send Cowboy After Stray!' },
        { k: 2, text: 'All: Gather Strays' },
        { k: 3, text: 'All: Circle & Graze' },
        { k: 4, text: 'All: Flank & Drive' }
      ];
    } else {
      crewOrderTitle.textContent = `Cowboy Crew (${crewCount} hired) · Press 1–4 · Z Close`;
      slots = [
        { k: 1, text: 'Flank & Drive' },
        { k: 2, text: 'Circle & Graze (Hold)' },
        { k: 3, text: 'Round Up Strays' },
        { k: 4, text: 'Rally on Trail Boss' }
      ];
    }
    crewOrderSlots.innerHTML = slots
      .map((s) => `<div class="crew-order-slot"><kbd>${s.k}</kbd>${s.text}</div>`)
      .join('');
    crewOrderBar.classList.add('visible');
  };

  const closeCrewBar = () => {
    crewBarOpen = false;
    crewBarTarget = null;
    crewOrderBar?.classList.remove('visible');
  };

  const toggleCrewBar = () => {
    const hs = dialogueDeps.herdSim;
    if (!hs || hs.hiredCowboyIds.length === 0) {
      dialogueDeps.survivalState?.pushToast?.('No cowboys hired yet! Talk to any free rider/hand in town or on the trail to hire them.', 'info');
      closeCrewBar();
      return;
    }
    if (crewBarOpen) {
      closeCrewBar();
      return;
    }
    crewBarOpen = true;
    crewBarTarget = liveReticleTarget;
    renderCrewOrderBar();
  };

  const executeCrewBarChoice = (num) => {
    const hs = dialogueDeps.herdSim;
    const hh = dialogueDeps.herdHydrator;
    const sv = dialogueDeps.survivalState;
    if (!hs || !crewBarOpen) return false;
    const tgt = crewBarTarget;

    if (tgt && tgt.kind === 'cowboy') {
      const cid = tgt.npcId;
      const cName = tgt.title;
      const fwdX = -Math.sin(controller.yaw);
      const fwdZ = -Math.cos(controller.yaw);
      if (num === 1) {
        hs.setIndividualCowboyOrder(cid, {
          order: INDIVIDUAL_ORDER.GO,
          targetX: controller.position.x + fwdX * 32,
          targetZ: controller.position.z + fwdZ * 32,
          label: 'Riding Out'
        });
        sv?.pushToast?.(`${cName}: "Heading out ahead, Boss!"`, 'good');
      } else if (num === 2) {
        hs.setIndividualCowboyOrder(cid, {
          order: INDIVIDUAL_ORDER.STAY,
          targetX: tgt.entity?.x ?? controller.position.x,
          targetZ: tgt.entity?.z ?? controller.position.z,
          label: 'Holding & Circling'
        });
        sv?.pushToast?.(`${cName}: "Staying put and circling easy."`, 'info');
      } else if (num === 3) {
        const strays = hh?.getActiveStrays?.('player_herd') || [];
        if (strays.length > 0) {
          hs.setIndividualCowboyOrder(cid, {
            order: INDIVIDUAL_ORDER.FETCH_STRAY,
            targetAnimalId: strays[0].id,
            label: 'Fetching Stray'
          });
          sv?.pushToast?.(`${cName}: "I'll cut that stray off and turn it back!"`, 'good');
        } else {
          hs.clearIndividualCowboyOrder(cid);
          sv?.pushToast?.(`${cName}: "No strays loose right now—watching the flank!"`, 'info');
        }
      } else if (num === 4) {
        hs.setIndividualCowboyOrder(cid, {
          order: INDIVIDUAL_ORDER.FOLLOW,
          label: 'Following Boss'
        });
        sv?.pushToast?.(`${cName}: "Right on your tail, Boss!"`, 'good');
      }
      closeCrewBar();
      return true;
    }

    if (tgt && tgt.kind === 'animal' && tgt.isStray) {
      if (num === 1) {
        // Dispatch the nearest hired cowboy directly after THIS exact stray!
        let bestId = hs.hiredCowboyIds[0];
        let bestD = Infinity;
        for (let i = 0; i < hs.hiredCowboyIds.length; i++) {
          const cid = hs.hiredCowboyIds[i];
          const cent = npcHydrator?.active?.get?.(cid);
          if (!cent) continue;
          const d = Math.hypot(cent.x - tgt.entity.x, cent.z - tgt.entity.z);
          if (d < bestD) { bestD = d; bestId = cid; }
        }
        hs.setIndividualCowboyOrder(bestId, {
          order: INDIVIDUAL_ORDER.FETCH_STRAY,
          targetAnimalId: tgt.animalId,
          label: 'Fetching Stray'
        });
        const prof = npcSim?.social?.profiles?.get?.(bestId);
        sv?.pushToast?.(`Sent ${prof?.firstName || 'cowboy'} to cut off the ${tgt.title}!`, 'good');
      } else if (num === 2) {
        hs.setCrewOrder(CREW_ORDER.GATHER);
        sv?.pushToast?.('Crew Order: Round up all strays!', 'good');
      } else if (num === 3) {
        hs.setCrewOrder(CREW_ORDER.HOLD);
        sv?.pushToast?.('Crew Order: Circle herd & let \'em graze.', 'info');
      } else if (num === 4) {
        hs.setCrewOrder(CREW_ORDER.FLANK);
        sv?.pushToast?.('Crew Order: Flank & drive forward!', 'good');
      }
      closeCrewBar();
      return true;
    }

    if (num === 1) {
      hs.setCrewOrder(CREW_ORDER.FLANK);
      sv?.pushToast?.('Crew Order: Ride flank & drive the herd!', 'good');
    } else if (num === 2) {
      hs.setCrewOrder(CREW_ORDER.HOLD);
      sv?.pushToast?.('Crew Order: Smooth circular grazing hold.', 'info');
    } else if (num === 3) {
      hs.setCrewOrder(CREW_ORDER.GATHER);
      sv?.pushToast?.('Crew Order: Fan out and round up strays!', 'good');
    } else if (num === 4) {
      hs.setCrewOrder(CREW_ORDER.RALLY);
      sv?.pushToast?.('Crew Order: Rally tight on Trail Boss!', 'warn');
    }
    closeCrewBar();
    return true;
  };

  const renderDialogueCard = (session, ent) => {
    if (!npcCard || !session || !ent) return;
    const p = ent.profile;
    const ctx = session.ctx;
    const jobMeta = NPC_JOB_META[p.job] || { label: 'Traveler' };
    const placeName = ent.group ? ent.group.name : (ent.locationMeta?.name || 'The Frontier');

    npcCard.classList.toggle('standoff-mode', Boolean(session.isStandoff && !session.ended));
    if (npcStandoffWrap) {
      npcStandoffWrap.classList.toggle('visible', Boolean(session.isStandoff && !session.ended));
    }

    if (npcCardName) npcCardName.textContent = `${p.fullName} · Age ${p.age} (${p.personality})`;
    if (npcCardJob) npcCardJob.textContent = jobMeta.label;
    if (npcCardMood) {
      const mood = ctx?.mood || { label: 'Steady', tone: 'neutral' };
      npcCardMood.textContent = mood.label;
      npcCardMood.className = `npc-card-mood tone-${mood.tone || 'neutral'}`;
    }
    if (npcCardMeta) npcCardMeta.textContent = `${ent.activityLabel} · ${placeName}`;
    if (npcCardLine) npcCardLine.textContent = session.speech || '"Safe trails ahead, traveler."';

    if (npcCardOutcome) {
      if (session.outcomeText) {
        npcCardOutcome.textContent = session.outcomeText;
        npcCardOutcome.className = `npc-card-outcome visible tone-${session.outcomeTone || 'neutral'}`;
      } else {
        npcCardOutcome.textContent = '';
        npcCardOutcome.className = 'npc-card-outcome';
      }
    }

    if (npcCardChoices) {
      npcCardChoices.innerHTML = '';
      if (!session.ended && Array.isArray(session.choices)) {
        session.choices.forEach((choice, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `npc-choice-btn tone-${choice.tone || 'neutral'}`;
          btn.disabled = Boolean(choice.disabled);

          const keySpan = document.createElement('span');
          keySpan.className = 'npc-choice-key';
          keySpan.textContent = String(idx + 1);

          const labelSpan = document.createElement('span');
          labelSpan.className = 'npc-choice-label';
          labelSpan.textContent = choice.label;

          const tagSpan = document.createElement('span');
          tagSpan.className = 'npc-choice-tag';
          tagSpan.textContent = choice.disabled && choice.disabledReason ? choice.disabledReason : (choice.tag || '');

          btn.appendChild(keySpan);
          btn.appendChild(labelSpan);
          btn.appendChild(tagSpan);

          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            handleDialogueChoice(idx, { viaMouse: true });
          });
          npcCardChoices.appendChild(btn);
        });
      }
    }

    if (npcCardRels) {
      npcCardRels.textContent = npcSim?.social ? npcSim.social.formatRelationshipsText(p.id) : '';
    }
    if (npcCardDesc) {
      npcCardDesc.textContent = ent.description ? `Appearance: ${ent.description}` : '';
    }
    updateDialogueHint();
    npcCard.classList.add('visible');
  };

  const handleDialogueChoice = (choiceIndex, { viaMouse = false } = {}) => {
    if (!isDialogueInteractive()) return false;
    const ent = activeDialogue.ent;
    const res = selectNpcDialogueChoice(activeDialogue.session, choiceIndex, {
      npcSim,
      memoryStore: dialogueDeps.npcMemory,
      playerVisible: getPlayerSnapshot(),
      lighting,
      nowSec: performance.now() * 0.001
    });
    if (!res) return false;

    applyDialogueEffects(ent, res.effects);
    renderDialogueCard(res.session, ent);

    if (res.session.ended) {
      document.body.classList.remove('npc-dialogue-active');
      activeDialogue.timer = 2.6;
      if (npcHydrator && !res.effects?.npcAction) {
        npcHydrator.setTalkingNpc(ent.id, 2.2);
      }
      // If the player clicked a conversation-ending choice with unlocked mouse, return cleanly to mouse-look
      if (viaMouse && !controller.isLocked && !controller.isInPortraitMode()) {
        controller.requestPointerLock();
      }
    } else {
      activeDialogue.timer = 22.0;
      npcHydrator?.setTalkingNpc(ent.id, 22.0);
    }
    return true;
  };

  // Clicking the 3D world outside the dialogue card while mouse is unlocked resumes mouse-look seamlessly
  if (renderer?.domElement) {
    renderer.domElement.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (!isDialogueInteractive() || controller.isLocked || controller.isInPortraitMode()) return;
      if (document.body.classList.contains('modal-active') || document.body.classList.contains('permadeath-active')) return;
      controller.requestPointerLock();
    });
  }

  controller.onInteractNpc = (ent) => {
    if (!npcCard || !ent || ent.isDead || ent.combatState === 'hostile') return;
    if (isDialogueInteractive() && activeDialogue.session.isStandoff) return;

    // If already mid-conversation with this NPC, just refresh their attention timer instead of resetting choices
    if (isDialogueInteractive() && activeDialogue.ent.id === ent.id) {
      activeDialogue.timer = 22.0;
      npcHydrator?.setTalkingNpc(ent.id, 22.0);
      return;
    }

    const session = startNpcDialogue({
      ent,
      npcSim,
      memoryStore: dialogueDeps.npcMemory,
      playerVisible: getPlayerSnapshot(),
      lighting,
      nowSec: performance.now() * 0.001
    });

    activeDialogue = { ent, session, timer: 22.0 };
    document.body.classList.add('npc-dialogue-active');
    npcHydrator?.setTalkingNpc(ent.id, 22.0);
    renderDialogueCard(session, ent);
  };

  // NPC-Initiated Standoff Hooks (Town Marshals, Wanted Confrontations & Armed Locals!)
  if (npcHydrator) {
    npcHydrator.onStandoffStart = ({
      leadEnt,
      backupEnts = [],
      patience = 10,
      maxPatience = 10,
      isWantedConfrontation = false,
      witnessMatch = null,
      bounty = 0
    }) => {
      if (!npcCard || !leadEnt || controller.isInPortraitMode()) return;
      const session = startNpcStandoffDialogue({
        ent: leadEnt,
        backupCount: backupEnts.length,
        isWantedConfrontation,
        witnessMatch,
        bounty,
        npcSim,
        memoryStore: dialogueDeps.npcMemory,
        playerVisible: getPlayerSnapshot(),
        lighting,
        nowSec: performance.now() * 0.001
      });
      activeDialogue = { ent: leadEnt, session, timer: maxPatience + 6.0 };
      document.body.classList.add('npc-dialogue-active');
      if (npcStandoffLabel) {
        npcStandoffLabel.textContent = isWantedConfrontation
          ? `Wanted Warrant · Marshal Confrontation`
          : (backupEnts.length > 0
            ? `Standoff · ${backupEnts.length + 1} Guns On You`
            : 'Standoff · Armed Local Watching');
      }
      if (npcStandoffTimer) npcStandoffTimer.textContent = `${patience.toFixed(1)}s`;
      if (npcStandoffFill) npcStandoffFill.style.width = `${Math.max(0, Math.min(100, (patience / maxPatience) * 100))}%`;
      renderDialogueCard(session, leadEnt);
    };

    npcHydrator.onStandoffUpdate = ({ backupCount = 0, patience = 0, maxPatience = 10, isWantedConfrontation = false }) => {
      if (!activeDialogue?.session?.isStandoff || activeDialogue.session.ended) return;
      activeDialogue.session.backupCount = backupCount;
      activeDialogue.timer = Math.max(activeDialogue.timer, patience + 3.0);
      if (npcStandoffLabel) {
        npcStandoffLabel.textContent = isWantedConfrontation
          ? 'Wanted Warrant · Marshal Confrontation'
          : (backupCount > 0
            ? `Standoff · ${backupCount + 1} Guns On You`
            : 'Standoff · Armed Local Watching');
      }
      if (npcStandoffTimer) npcStandoffTimer.textContent = `${patience.toFixed(1)}s`;
      if (npcStandoffFill) {
        npcStandoffFill.style.width = `${Math.max(0, Math.min(100, (patience / Math.max(0.1, maxPatience)) * 100))}%`;
      }
    };

    npcHydrator.onStandoffEnd = ({ reason, leadEnt, backupCount = 0 }) => {
      if (!activeDialogue?.session?.isStandoff) return;
      if (activeDialogue.session.ended) {
        // Already ended via player clicking a choice
        if (npcStandoffWrap) npcStandoffWrap.classList.remove('visible');
        if (npcCard) npcCard.classList.remove('standoff-mode');
        return;
      }

      document.body.classList.remove('npc-dialogue-active');
      activeDialogue.session.ended = true;
      activeDialogue.session.choices = [];

      if (reason === 'holdup_seized') {
        closeNpcDialogue({ clearTalking: false });
      } else if (reason === 'stood_down') {
        activeDialogue.session.speech =
          backupCount > 0
            ? `"Smartest move you could make. Stand down, folks—keep your eyes open though."`
            : `"Smart choice. Keep it holstered while you're in town."`;
        activeDialogue.session.outcomeText = 'Weapon holstered · Standoff defused';
        activeDialogue.session.outcomeTone = 'good';
        if (activeDialogue.session.ctx) {
          activeDialogue.session.ctx.mood = { label: 'Guarded', tone: 'neutral' };
        }
        renderDialogueCard(activeDialogue.session, leadEnt || activeDialogue.ent);
        activeDialogue.timer = 2.8;
      } else if (reason === 'timeout' || reason === 'escalated') {
        activeDialogue.session.speech =
          backupCount > 0
            ? `"Time's up! Open fire—take 'em down!"`
            : `"You asked for it—draw!"`;
        activeDialogue.session.outcomeText =
          backupCount > 0 ? `${backupCount + 1} armed locals opening fire!` : 'Gunfight started!';
        activeDialogue.session.outcomeTone = 'danger';
        if (activeDialogue.session.ctx) {
          activeDialogue.session.ctx.mood = { label: 'Hostile', tone: 'danger' };
        }
        renderDialogueCard(activeDialogue.session, leadEnt || activeDialogue.ent);
        activeDialogue.timer = 2.2;
      } else {
        closeNpcDialogue({ clearTalking: false });
      }
    };
  }

  let isDraggingTime = false;

  const refreshModeText = () => {
    if (controller.devMode) {
      hudMode.textContent = '⚠ DEVELOPER FLY MODE (Scroll speed · Shift+F / F2 to exit)';
    } else {
      const viewLabel = controller.gameplayViewMode === 'first_person' ? '1st Person' : '3rd Person';
      hudMode.textContent = `View: ${viewLabel} (V toggle · ? controls · M map)`;
    }
  };

  const pauseCard = document.getElementById('pause-overlay-card');
  const overlayResumeBtn = document.getElementById('overlay-resume-btn');
  const overlaySaveStatus = document.getElementById('overlay-save-status');
  const btnSaveNow = document.getElementById('btn-save-now');
  const btnNewRun = document.getElementById('btn-new-run');
  const btnUnstuckTrail = document.getElementById('btn-unstuck-trail');
  const setSensSlider = document.getElementById('set-sens-slider');
  const setSensVal = document.getElementById('set-sens-val');
  const setVolSlider = document.getElementById('set-vol-slider');
  const setVolVal = document.getElementById('set-vol-val');
  const setQualVal = document.getElementById('set-qual-val');
  const qualityBtns = document.querySelectorAll('.quality-btn');
  const overlayTabBtns = document.querySelectorAll('.overlay-tab-btn');
  const paneControls = document.getElementById('overlay-pane-controls');
  const paneSettings = document.getElementById('overlay-pane-settings');

  const setOverlayTab = (tabId) => {
    overlayTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.overlayTab === tabId));
    paneControls?.classList.toggle('active', tabId === 'controls');
    paneSettings?.classList.toggle('active', tabId === 'settings');
  };
  overlayTabBtns.forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      setOverlayTab(b.dataset.overlayTab || 'controls');
    });
  });
  pauseCard?.addEventListener('click', (e) => e.stopPropagation());

  const resumeFromOverlay = () => {
    if (controller.isInPortraitMode()) return;
    clickOverlay.classList.add('hidden');
    controller.requestPointerLock();
  };
  overlayResumeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    resumeFromOverlay();
  });
  clickOverlay.addEventListener('click', (e) => {
    if (e.target === clickOverlay) resumeFromOverlay();
  });

  // External pause/settings callbacks bound from main.js
  const pauseCallbacks = {
    onSensitivityChange: null,
    onVolumeChange: null,
    onQualityChange: null,
    onUnstuck: null,
    onSaveNow: null,
    onNewRun: null
  };

  setSensSlider?.addEventListener('input', () => {
    const val = Number(setSensSlider.value) || 1.0;
    if (setSensVal) setSensVal.textContent = `${val.toFixed(2)}×`;
    pauseCallbacks.onSensitivityChange?.(val);
  });
  setVolSlider?.addEventListener('input', () => {
    const pct = Number(setVolSlider.value) || 0;
    if (setVolVal) setVolVal.textContent = `${pct}%`;
    pauseCallbacks.onVolumeChange?.(pct / 100);
  });
  qualityBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = btn.dataset.quality || 'high';
      qualityBtns.forEach((b) => b.classList.toggle('active', b.dataset.quality === q));
      if (setQualVal) setQualVal.textContent = q[0].toUpperCase() + q.slice(1);
      pauseCallbacks.onQualityChange?.(q);
    });
  });
  btnUnstuckTrail?.addEventListener('click', (e) => {
    e.stopPropagation();
    pauseCallbacks.onUnstuck?.();
    resumeFromOverlay();
  });
  btnSaveNow?.addEventListener('click', (e) => {
    e.stopPropagation();
    const ok = pauseCallbacks.onSaveNow?.();
    if (overlaySaveStatus) {
      overlaySaveStatus.textContent = ok ? '✓ Saved Just Now' : '● Progress Auto-Cached';
    }
  });
  btnNewRun?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (window.confirm('Discard your current saved run and start a brand-new traveler in Port Merrick?')) {
      pauseCallbacks.onNewRun?.();
    }
  });

  controller.onLockChange = (locked) => {
    const blocked = document.body.classList.contains('modal-active') || document.body.classList.contains('permadeath-active');
    const inDialogue = isDialogueInteractive();
    if (!locked && inDialogue) {
      lastDialogueUnlockMs = performance.now();
    }
    const showPauseOverlay =
      !locked &&
      !controller.gameplayEngaged &&
      !controller.isInPortraitMode() &&
      !controller.isTransitioning() &&
      !topoMap.isOpen() &&
      !inDialogue &&
      !blocked;
    clickOverlay.classList.toggle('hidden', !showPauseOverlay);
    if (inDialogue) updateDialogueHint();
    if (controller.isInPortraitMode() || blocked) {
      crosshair.style.opacity = '0';
    } else {
      const active = locked || controller.gameplayEngaged;
      crosshair.style.opacity = active ? (controller.gameplayViewMode === 'first_person' ? '0.8' : '0.42') : '0.18';
    }
  };

  controller.onCameraModeChange = (mode, { transitioning = false } = {}) => {
    refreshModeText();
    if (mode === 'creator' || mode === 'shop') {
      clickOverlay.classList.add('hidden');
      crosshair.style.opacity = '0';
      if (topoMap.isOpen()) topoMap.close();
    } else if (!transitioning) {
      const showPause = !controller.isLocked && !controller.gameplayEngaged && !topoMap.isOpen() && !isDialogueInteractive();
      clickOverlay.classList.toggle('hidden', !showPause);
      const active = controller.isLocked || controller.gameplayEngaged;
      crosshair.style.opacity = active
        ? (mode === 'first_person' ? '0.8' : '0.42')
        : '0.18';
    }
  };

  controller.onModeChange = (isDev) => {
    devPanel.classList.toggle('visible', isDev);
    refreshModeText();
  };
  refreshModeText();

  controller.onFlySpeedChange = (speed) => {
    devSpeedSlider.value = String(Math.round(speed));
    devSpeedVal.textContent = `${Math.round(speed)} m/s`;
  };

  devSpeedSlider.addEventListener('input', () => {
    controller.setFlySpeed(Number(devSpeedSlider.value));
  });

  devTimeSlider.addEventListener('mousedown', () => (isDraggingTime = true));
  devTimeSlider.addEventListener('mouseup', () => (isDraggingTime = false));
  devTimeSlider.addEventListener('input', () => {
    lighting.setTimeHours(Number(devTimeSlider.value));
  });

  devCycleSlider.addEventListener('input', () => {
    lighting.cycleSpeed = Number(devCycleSlider.value);
    devCycleVal.textContent = `${lighting.cycleSpeed.toFixed(1)}x`;
  });

  const togglePause = () => {
    lighting.paused = !lighting.paused;
    devPauseBtn.textContent = lighting.paused ? 'Resume Cycle' : 'Pause Cycle';
    devPauseBtn.classList.toggle('active', lighting.paused);
  };
  devPauseBtn.addEventListener('click', togglePause);

  devExitBtn.addEventListener('click', () => {
    controller.setDevMode(false);
  });

  if (devHitboxesBtn) {
    devHitboxesBtn.addEventListener('click', () => {
      controller.toggleHitboxDebug();
    });
  }

  controller.onHitboxDebugChange = (enabled) => {
    if (hitboxLegend) hitboxLegend.classList.toggle('visible', enabled);
    if (devHitboxesBtn) devHitboxesBtn.classList.toggle('active', enabled);
  };

  document.querySelectorAll('.dev-presets .dev-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      lighting.setTimeHours(Number(btn.dataset.time));
    });
  });

  const teleportToKey = (key) => {
    const s = WORLD_CONFIG.settlements[key];
    if (!s) return;
    controller.teleportTo(s.spawn.x, s.spawn.z, s.spawn.yaw);
  };
  document.querySelectorAll('.dev-teleports .dev-btn').forEach((btn) => {
    btn.addEventListener('click', () => teleportToKey(btn.dataset.settlement));
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'F3' && !e.repeat) {
      e.preventDefault();
      f3Visible = !f3Visible;
      if (f3Panel) {
        f3Panel.classList.toggle('visible', f3Visible);
        f3Panel.setAttribute('aria-hidden', f3Visible ? 'false' : 'true');
      }
      return;
    }
    if (controller.isInPortraitMode() || controller.isTransitioning()) return;
    if (e.code === 'KeyM') {
      topoMap.toggle();
      return;
    }
    if (e.code === 'Slash' && !e.repeat && !topoMap.isOpen() && !document.body.classList.contains('modal-active') && !document.body.classList.contains('permadeath-active')) {
      e.preventDefault();
      if (clickOverlay.classList.contains('hidden')) {
        if (document.pointerLockElement) document.exitPointerLock?.();
        controller.keys?.clear();
        setOverlayTab('controls');
        clickOverlay.classList.remove('hidden');
      } else {
        resumeFromOverlay();
      }
      return;
    }
    if (e.code === 'Escape' && topoMap.isOpen()) {
      topoMap.close();
      return;
    }
    if (topoMap.isOpen()) return;
    if (document.body.classList.contains('modal-active') || document.body.classList.contains('permadeath-active')) return;

    // Zero-Pause Mounted Crew Order Bar ([1]-[4] execute order cleanly without unlocking mouse or drawing guns!)
    if (crewBarOpen && !controller.devMode) {
      if (e.code === 'Escape' && !e.repeat) {
        closeCrewBar();
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (!e.repeat && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4')) {
        const num = Number(e.code.slice(5));
        if (executeCrewBarChoice(num)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
      }
    }

    // Interactive NPC Dialogue Replies ([1]-[4] keep mouse-look active; second [Esc] while unlocked closes dialogue)
    if (isDialogueInteractive() && !controller.devMode) {
      if (e.code === 'Escape' && !e.repeat && !controller.isLocked && performance.now() - lastDialogueUnlockMs > 250) {
        closeNpcDialogue();
        return;
      }
      if (!e.repeat && (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4')) {
        const idx = Number(e.code.slice(5)) - 1;
        if (handleDialogueChoice(idx, { viaMouse: false })) {
          e.preventDefault();
          return;
        }
      }
    }

    if (controller.devMode && e.code === 'Digit6') teleportToKey('portMerrick');
    else if (controller.devMode && e.code === 'Digit7') teleportToKey('hollowbrook');
    else if (controller.devMode && e.code === 'Digit8') teleportToKey('ashfordCreek');
    else if (controller.devMode && e.code === 'Digit9') teleportToKey('scarletGorge');
    else if (controller.devMode && e.code === 'Digit0') teleportToKey('silverpeak');
    else if (controller.devMode && e.code === 'Minus') lighting.setTimeHours(lighting.timeHours - 0.5);
    else if (controller.devMode && e.code === 'Equal') lighting.setTimeHours(lighting.timeHours + 0.5);
  });

  let frames = 0;
  let fpsAccum = 0;
  let currentFps = 60;
  let lastHudTimeText = '';
  let lastDevClockText = '';
  let lastDevSliderVal = '';
  let lastContractHtml = '';
  let lastContractHidden = true;
  let devStatsAccum = 0;

  // Compact Active Contract HUD badge (top-left, only visible when on an active job/caravan)
  const contractBadge = document.createElement('div');
  contractBadge.id = 'hud-contract-badge';
  contractBadge.style.cssText =
    'position:fixed;top:64px;left:18px;z-index:22;display:none;pointer-events:none;' +
    'background:rgba(20,16,12,0.82);border:1px solid rgba(235,193,108,0.45);border-radius:8px;' +
    'padding:8px 12px;color:#f4e8d1;font-family:Georgia,serif;font-size:12px;line-height:1.35;' +
    'box-shadow:0 4px 14px rgba(0,0,0,0.45);max-width:290px;';
  document.body.appendChild(contractBadge);

  return {
    bindPauseSettings({ initial = null, onSensitivityChange = null, onVolumeChange = null, onQualityChange = null, onUnstuck = null, onSaveNow = null, onNewRun = null } = {}) {
      pauseCallbacks.onSensitivityChange = onSensitivityChange;
      pauseCallbacks.onVolumeChange = onVolumeChange;
      pauseCallbacks.onQualityChange = onQualityChange;
      pauseCallbacks.onUnstuck = onUnstuck;
      pauseCallbacks.onSaveNow = onSaveNow;
      pauseCallbacks.onNewRun = onNewRun;
      if (initial) {
        if (setSensSlider && Number.isFinite(initial.mouseSensitivity)) {
          setSensSlider.value = initial.mouseSensitivity.toFixed(2);
          if (setSensVal) setSensVal.textContent = `${initial.mouseSensitivity.toFixed(2)}×`;
        }
        if (setVolSlider && Number.isFinite(initial.masterVolume)) {
          const pct = Math.round(initial.masterVolume * 100);
          setVolSlider.value = String(pct);
          if (setVolVal) setVolVal.textContent = `${pct}%`;
        }
        if (initial.qualityPreset) {
          qualityBtns.forEach((b) => b.classList.toggle('active', b.dataset.quality === initial.qualityPreset));
          if (setQualVal) setQualVal.textContent = initial.qualityPreset[0].toUpperCase() + initial.qualityPreset.slice(1);
        }
      }
    },
    bindDialogueSystems({ characterRig = null, survivalState = null, combat = null, npcMemory = null, contractSystem = null, wagonManager = null, stableSystem = null, herdSim = null, herdHydrator = null } = {}) {
      if (characterRig) dialogueDeps.characterRig = characterRig;
      if (survivalState) dialogueDeps.survivalState = survivalState;
      if (combat) dialogueDeps.combat = combat;
      if (npcMemory) dialogueDeps.npcMemory = npcMemory;
      if (herdSim) {
        dialogueDeps.herdSim = herdSim;
        topoMap.setHerdSim?.(herdSim);
      }
      if (herdHydrator) dialogueDeps.herdHydrator = herdHydrator;
      if (contractSystem) {
        dialogueDeps.contractSystem = contractSystem;
        topoMap.setContractSystem?.(contractSystem);
      }
      if (wagonManager || stableSystem) {
        topoMap.setPlayerAssets?.({ wagonManager, stableSystem });
      }
    },
    toggleCrewBar,
    isCrewBarOpen: () => crewBarOpen,
    isDialogueOpen: () => isDialogueInteractive(),
    closeNpcDialogue,
    update(dt) {
      frames++;
      fpsAccum += dt;
      if (fpsAccum >= 0.4) {
        currentFps = Math.round(frames / fpsAccum);
        frames = 0;
        fpsAccum = 0;
        devFps.textContent = `${currentFps} FPS`;
        if (f3Fps) f3Fps.textContent = `${currentFps} FPS`;
      }

      // F3 Survival, Temperature, Wetness & Hitbox Frostbite Debug Telemetry (throttled ~6 Hz)
      if (f3Visible && f3Body && dialogueDeps.survivalState) {
        f3Accum += dt;
        if (f3Accum >= 0.16) {
          f3Accum = 0;
          const sv = dialogueDeps.survivalState;
          const tel = sv.lastTelemetry || {};
          const zp = tel.zoneProtection || { head: 0, hands: 0, torso: 0, feet: 0 };
          const fb = sv.frostbite || { head: 0, hands: 0, torso: 0, feet: 0 };
          const p = controller.position;
          const wetRateStr = sv.wetnessRate > 0.01
            ? `+${sv.wetnessRate.toFixed(1)}/s (Soaking)`
            : (sv.wetnessRate < -0.01 ? `${sv.wetnessRate.toFixed(1)}/s (Drying)` : '0.0/s');
          const legPen = Math.round((sv.getLegImpairmentFactor?.(Boolean(dialogueDeps.combat?.getEquippedWeaponSpec?.()?.twoHanded)) || 0) * 100);
          const handPen = Math.round((sv.getHandImpairmentFactor?.() || 0) * 100);
          const wz = sv.wetnessZones || { feet: sv.wetness, legs: sv.wetness, torso: sv.wetness };
          f3Body.innerHTML =
            `<div class="f3-sec">Climate &amp; Wetness</div>` +
            `Biome: ${tel.biomeName || 'Frontier'} · Elev: ${(tel.elevation || 0).toFixed(1)}m<br />` +
            `Base Amb: ${(tel.baseAmbient || 50).toFixed(1)} · Target: ${sv.ambientTemp.toFixed(1)} · Body: ${sv.bodyTemp.toFixed(1)}<br />` +
            `Insul: ${(tel.rawInsulation || 0).toFixed(0)} → Eff: ${(tel.effectiveInsulation || 0).toFixed(1)} · Heat Stress: ${sv.heatExhaustion.toFixed(1)}%<br />` +
            `Wetness: ${sv.wetness.toFixed(1)}% (${wetRateStr})<br />` +
            `Zones: Feet ${wz.feet.toFixed(0)}% · Legs ${wz.legs.toFixed(0)}% · Torso ${wz.torso.toFixed(0)}%<br />` +
            `<div class="f3-sec">Hitbox Frostbite (Clothing Shield)</div>` +
            `Head (Hat/Scarf): ${fb.head.toFixed(1)}% · Shield ${Math.round(zp.head * 100)}%<br />` +
            `Hands (Gloves):   ${fb.hands.toFixed(1)}% · Shield ${Math.round(zp.hands * 100)}%<br />` +
            `Torso (Coat):     ${fb.torso.toFixed(1)}% · Shield ${Math.round(zp.torso * 100)}%<br />` +
            `Feet (Boots):     ${fb.feet.toFixed(1)}% · Shield ${Math.round(zp.feet * 100)}%<br />` +
            `<div class="f3-sec">Wounds &amp; Functional Penalties</div>` +
            `Bleed: ${sv.bleeding.toFixed(2)}/s · Leg Frac: ${sv.legFracture.toFixed(0)}%${sv.legSplinted ? ' [SPLINT]' : ''}${sv.hasItem('wooden_crutch') ? ' [CRUTCH]' : ''}<br />` +
            `Arm Wound: ${sv.armInjury.toFixed(0)}% · Lodged Lead: ${sv.bulletLodged ? 'YES' : 'No'}<br />` +
            `Move Pen: -${legPen}% · Aim/Reload Pen: +${handPen}%<br />` +
            `<div class="f3-sec">Water &amp; Position</div>` +
            `Depth: ${(tel.waterDepth || 0).toFixed(2)}m · River Flow: ${(tel.riverSpeed || 0).toFixed(2)} · Pos: ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`;
        }
      }

      const loc = getCurrentLocationInfo(controller.position);
      if (hudTitle && hudTitle.textContent !== loc.title) {
        hudTitle.textContent = loc.title;
      }
      if (hudRegion && hudRegion.textContent !== loc.subtitle) {
        hudRegion.textContent = loc.subtitle;
      }

      // First-Visit Location / Wonder Discovery Banner (persisted in survivalState.discoveredLocations!)
      const discSet = dialogueDeps.survivalState?.discoveredLocations;
      if (
        locBanner &&
        discSet &&
        !controller.isInPortraitMode() &&
        !controller.devMode &&
        !document.body.classList.contains('permadeath-active') &&
        loc.title &&
        loc.title !== lastBannerTitle
      ) {
        lastBannerTitle = loc.title;
        if (!discSet.has(loc.title)) {
          discSet.add(loc.title);
          const eyebrowMap = {
            wonder: '★ FRONTIER WONDER DISCOVERED',
            settlement: 'SETTLEMENT REACHED',
            native: 'TRIBAL TERRITORY',
            lake: 'WATERS DISCOVERED',
            coast: 'COASTLINE',
            biome: 'NEW REGION ENTERED'
          };
          if (locBannerEyebrow) locBannerEyebrow.textContent = eyebrowMap[loc.kind] || 'FRONTIER DISCOVERY';
          if (locBannerTitle) locBannerTitle.textContent = loc.title;
          if (locBannerSub) locBannerSub.textContent = loc.subtitle || '';
          locBanner.classList.add('visible');
          locBannerTimer = 4.2;
        }
      }
      if (locBannerTimer > 0) {
        locBannerTimer -= dt;
        if (locBannerTimer <= 0 && locBanner) {
          locBanner.classList.remove('visible');
        }
      }

      const { clock, phase } = lighting.getTimeLabel();
      const nextHudTime = `${clock} — ${phase}${lighting.paused ? ' (Paused)' : ''}`;
      if (nextHudTime !== lastHudTimeText) {
        lastHudTimeText = nextHudTime;
        hudTime.textContent = nextHudTime;
      }
      if (clock !== lastDevClockText) {
        lastDevClockText = clock;
        devTimeVal.textContent = clock;
      }

      if (!isDraggingTime) {
        const nextSliderVal = lighting.timeHours.toFixed(2);
        if (nextSliderVal !== lastDevSliderVal) {
          lastDevSliderVal = nextSliderVal;
          devTimeSlider.value = nextSliderVal;
        }
      }

      if (interactionPrompt) {
        const prompt = isDialogueInteractive() ? null : controller.getInteractionPrompt?.();
        if (prompt) {
          interactionPrompt.classList.add('visible');
          if (interactionKey && interactionKey.textContent !== prompt.key) {
            interactionKey.textContent = prompt.key;
          }
          if (interactionText && interactionText.textContent !== prompt.text) {
            interactionText.textContent = prompt.text;
          }
        } else {
          interactionPrompt.classList.remove('visible');
        }
      }

      if (activeDialogue && npcCard) {
        activeDialogue.timer -= dt;
        const ent = activeDialogue.ent;
        const isStandoff = Boolean(activeDialogue.session?.isStandoff);
        const maxDist = isStandoff ? 36.0 : 6.5;
        const distNpc = Math.hypot(controller.position.x - ent.x, controller.position.z - ent.z);
        const interrupted =
          ent.isDead ||
          (ent.combatState === 'hostile' && !activeDialogue.session?.ended) ||
          controller.isInPortraitMode() ||
          document.body.classList.contains('modal-active') ||
          document.body.classList.contains('permadeath-active');
        if (activeDialogue.timer <= 0 || distNpc > maxDist || interrupted) {
          closeNpcDialogue({ clearTalking: !ent.isDead && ent.combatState !== 'hostile' });
        }
      }

      if (controller.devMode) {
        devStatsAccum += dt;
        if (devStatsAccum >= 0.2) {
          devStatsAccum = 0;
          const p = controller.position;
          const calls = renderer ? renderer.info.render.calls : '-';
          const tris = renderer ? `${(renderer.info.render.triangles / 1000).toFixed(1)}k` : '-';
          const chunks = terrainStreamer ? terrainStreamer.getChunkCount() : '-';
          const hydrCount = npcHydrator ? ` · 3D: ${npcHydrator.getActiveCount()}` : '';
          const npcNote = npcSim ? `<br />NPCs: ${npcSim.groups.length} groups · ${npcSim.registry.poolSize - npcSim.registry.dormantIds.length}/${npcSim.registry.poolSize} active${hydrCount}` : '';
          devStats.innerHTML =
            `Pos: ${p.x.toFixed(0)}, ${p.y.toFixed(1)}, ${p.z.toFixed(0)}<br />` +
            `Zone: ${loc.title}<br />` +
            `Chunks: ${chunks} · Draws: ${calls} · Tris: ${tris}${npcNote}`;
        }
      }

      // Update Active Contract HUD Badge
      const activeJob = dialogueDeps.contractSystem?.getActiveContract?.();
      const hideJob = !activeJob || controller.isInPortraitMode() || controller.devMode || document.body.classList.contains('permadeath-active');
      if (hideJob) {
        if (!lastContractHidden) {
          lastContractHidden = true;
          contractBadge.style.display = 'none';
        }
      } else {
        if (lastContractHidden) {
          lastContractHidden = false;
          contractBadge.style.display = 'block';
        }
        const distM = Math.hypot(controller.position.x - activeJob.destX, controller.position.z - activeJob.destZ);
        const distStr = distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`;
        let statusLine = `Destination: ${activeJob.destName} (${distStr})`;
        if (activeJob.type === 'caravan') {
          const grp = npcSim?.groups?.find((g) => g.id === activeJob.groupId);
          if (grp?.mode === 'staging') {
            statusLine = `Departs ${grp.departClockLabel || 'soon'} · Talk to Roll Out Early or Board Wagon [T]`;
          } else if (grp?.mode === 'camp') {
            statusLine = `Camped for the night (${distStr} left) · Resumes at dawn`;
          } else if (grp) {
            statusLine = `En route to ${activeJob.destName} (${distStr}) · [T] Board Wagon`;
          }
        } else if (activeJob.type === 'cattle_drive') {
          const liveHead = dialogueDeps.herdSim?.getPlayerHerdCount?.() ?? 0;
          const hired = dialogueDeps.herdSim?.hiredCowboyIds?.length ?? 0;
          statusLine = `${liveHead}/${activeJob.startHeadCount} head · ${hired} crew · ${distStr} to ${activeJob.destName} · [Z] Crew · [G] Whoop`;
        } else if (activeJob.type === 'npc_cattle_drive') {
          const pct = Math.min(100, Math.round(((activeJob.escortTime || 0) / Math.max(1, activeJob.escortTargetTime || 75)) * 100));
          statusLine = `Flank shift ${pct}% complete · Ride near the herd & watch for rustlers`;
        }
        const payStr = activeJob.rewardCash > 0 ? ` · Pay $${activeJob.rewardCash}` : '';
        const nextContractHtml =
          `<div style="color:#f0c674;font-weight:700;letter-spacing:0.3px;">📜 ${activeJob.title}${payStr}</div>` +
          `<div style="color:#d6c7ae;font-size:11px;margin-top:2px;">${statusLine}</div>`;
        if (nextContractHtml !== lastContractHtml) {
          lastContractHtml = nextContractHtml;
          contractBadge.innerHTML = nextContractHtml;
        }
      }

      // 46m Reticle Target Pill (for Hired Cowboys & Stray Cattle — enables zero-pause mounted [Z] targeting!)
      reticleScanAccum += dt;
      if (reticleScanAccum >= 0.12) {
        reticleScanAccum = 0;
        if (controller.isInPortraitMode() || controller.devMode || isDialogueInteractive() || document.body.classList.contains('modal-active')) {
          liveReticleTarget = null;
        } else if (controller.camera && controller._tmpVecA) {
          controller.camera.getWorldDirection(controller._tmpVecA);
          const cb = npcHydrator?.getReticleCowboyTarget?.(controller.camera.position, controller._tmpVecA, 46) || null;
          const an = !cb ? (dialogueDeps.herdHydrator?.getReticleAnimalTarget?.(controller.camera.position, controller._tmpVecA, 46) || null) : null;
          liveReticleTarget = cb || (an && (an.isStray || dialogueDeps.herdHydrator?.ropedEntity === an.entity) ? an : null);
        }
        if (reticlePill) {
          if (liveReticleTarget) {
            reticlePill.innerHTML = `<div class="rtp-title">${liveReticleTarget.title}</div><div class="rtp-sub">${liveReticleTarget.subtitle}</div>`;
            reticlePill.classList.add('visible');
          } else {
            reticlePill.classList.remove('visible');
          }
        }
      }

      // Timed Action Progress Pill (only shown for committing / noticeable actions >= 0.6s!)
      if (actionBar) {
        const act = controller.getActiveAction?.();
        if (act && act.label && !controller.isInPortraitMode()) {
          actionBar.classList.add('visible');
          if (actionLabel) actionLabel.textContent = act.label;
          if (actionHint) actionHint.textContent = act.cancellable ? 'Shift / Aim to Cancel' : '';
          if (actionFill) actionFill.style.width = `${Math.round(act.progress * 100)}%`;
        } else {
          actionBar.classList.remove('visible');
        }
      }

      // Wild Horse Break-In Balance Minigame UI
      const bi = dialogueDeps.herdHydrator?.breakIn;
      if (tameMinigame) {
        if (bi) {
          tameMinigame.classList.add('visible');
          if (tameTitle && tameTitle.firstElementChild) {
            tameTitle.firstElementChild.textContent = `Breaking In: ${bi.horseLabel}`;
          }
          if (tameProgress) tameProgress.textContent = `${bi.hits} / ${bi.hitsNeeded}`;
          if (tameZone) {
            const leftPct = Math.max(0, (bi.zoneCenter - bi.zoneHalfWidth) * 100);
            const widthPct = Math.min(100 - leftPct, bi.zoneHalfWidth * 200);
            tameZone.style.left = `${leftPct.toFixed(1)}%`;
            tameZone.style.width = `${widthPct.toFixed(1)}%`;
          }
          if (tameCursor) {
            tameCursor.style.left = `${(bi.cursor * 100).toFixed(1)}%`;
          }
        } else {
          tameMinigame.classList.remove('visible');
        }
      }

      topoMap.update(dt);
    },
    openWantedBoard: (board) => {
      const modal = document.getElementById('wanted-board-modal');
      if (!modal || !board) return;
      if (document.pointerLockElement) document.exitPointerLock?.();
      controller.keys?.clear();
      const sId = board.settlementId || null;
      const sName = board.settlementName || 'Frontier Town';
      const simDays = npcSim?.simDays || 1.0;
      const snap = getPlayerSnapshot();
      const reports = dialogueDeps.npcMemory?.getReportsKnownAt?.({
        settlementId: sId,
        locationName: sName,
        simDays
      }) || [];
      const matchEval = dialogueDeps.npcMemory?.evaluateWitnessMatch?.({
        settlementId: sId,
        locationName: sName,
        playerVisible: snap,
        simDays
      });
      const localNews = npcSim?.getKnownEventsForSettlement?.(sId) || [];

      modal.innerHTML = '';
      const dlg = document.createElement('div');
      dlg.className = 'frontier-dialog';
      const head = document.createElement('div');
      head.className = 'frontier-dialog-head';
      head.innerHTML = `<div><h2>${board.title || `${sName} Notice Board`}</h2><div class="frontier-dialog-sub">Only witness flyers & frontier news that have physically arrived in ${sName} appear here</div></div>`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'topo-btn';
      closeBtn.textContent = 'Close (Esc)';
      const closeBoard = () => {
        modal.classList.remove('visible');
        modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('modal-active');
        if (!controller.isInPortraitMode()) controller.requestPointerLock();
      };
      closeBtn.addEventListener('click', closeBoard);
      head.appendChild(closeBtn);

      const body = document.createElement('div');
      body.className = 'frontier-dialog-body';

      // Disguise / Recognition Check Banner
      const banner = document.createElement('div');
      banner.className = 'frontier-assayer-banner';
      const matchText = matchEval
        ? `⚠ Your current look matches a posted description here (${Math.round(matchEval.confidence * 100)}% — ${matchEval.tier.toUpperCase()}). Matched: ${matchEval.matchedTraits.join(', ') || 'general silhouette'}. Swap coat/hat at an Outfitter or shave/cut hair at a Barber!`
        : (reports.length > 0
          ? `✓ Your current appearance does not match the flyers posted in ${sName}.`
          : `All quiet in ${sName} — no active wanted flyers have reached this board.`);
      banner.innerHTML = `<div><div class="frontier-assayer-title">Your Current Appearance</div><div class="frontier-assayer-sub">${snap.fullDescription}<br /><strong style="color:${matchEval ? '#ff988a' : '#a6ebb4'};">${matchText}</strong></div></div>`;
      body.appendChild(banner);

      // Posted Wanted Flyers
      const secW = document.createElement('div');
      secW.style.marginTop = '12px';
      secW.innerHTML = `<div style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#f1c681;margin-bottom:8px;">Posted Wanted Descriptions (${reports.length})</div>`;
      if (reports.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'frontier-tip-box';
        empty.textContent = `No criminal descriptions are currently posted in ${sName}. Crimes committed far away won't appear here until caravans, travelers, or marshals carry word.`;
        secW.appendChild(empty);
      } else {
        const grid = document.createElement('div');
        grid.className = 'frontier-item-grid';
        for (const rep of reports) {
          const card = document.createElement('div');
          card.className = 'frontier-item-card';
          card.innerHTML =
            `<div class="frontier-item-top"><div class="frontier-item-name">WANTED · ${rep.crimeLabel.toUpperCase()}</div><div class="frontier-item-price">$${rep.bounty}</div></div>` +
            `<div class="frontier-item-desc"><strong>Witness Description:</strong> ${rep.description}</div>` +
            `<div class="frontier-item-foot"><span class="frontier-item-owned">Origin: ${rep.locationName}</span><span class="frontier-item-owned">Known in ${rep.knownSettlements.size} town(s)</span></div>`;
          grid.appendChild(card);
        }
        secW.appendChild(grid);
      }
      body.appendChild(secW);

      // Carried Frontier News arrived in this town
      const secN = document.createElement('div');
      secN.style.marginTop = '14px';
      secN.innerHTML = `<div style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#f1c681;margin-bottom:8px;">Frontier Word Arrived in ${sName} (${localNews.length})</div>`;
      if (localNews.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'frontier-tip-box';
        empty.textContent = `No recent dispatches have arrived by caravan or steamer in ${sName} yet.`;
        secN.appendChild(empty);
      } else {
        for (let i = 0; i < Math.min(6, localNews.length); i++) {
          const ev = localNews[i];
          const row = document.createElement('div');
          row.className = 'frontier-tip-box';
          row.style.marginBottom = '6px';
          row.textContent = `[Day ${ev.day} · ${ev.clock}] ${ev.text}`;
          secN.appendChild(row);
        }
      }
      body.appendChild(secN);

      dlg.append(head, body);
      modal.appendChild(dlg);
      modal.classList.add('visible');
      modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('modal-active');

      const onKey = (e) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          window.removeEventListener('keydown', onKey);
          closeBoard();
        }
      };
      window.addEventListener('keydown', onKey);
      modal.onclick = (e) => {
        if (e.target === modal) {
          window.removeEventListener('keydown', onKey);
          closeBoard();
        }
      };
    },
    isWantedBoardOpen: () => Boolean(document.getElementById('wanted-board-modal')?.classList.contains('visible'))
  };
}
