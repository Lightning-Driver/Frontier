import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { NPC_JOB_META } from '../npc/npcSocial.js';
import { buildPlayerVisibleSnapshot, createNpcMemoryStore } from '../npc/npcMemory.js';
import { selectNpcDialogueChoice, startNpcDialogue, startNpcStandoffDialogue } from '../npc/npcDialogue.js';
import { createTopoMap } from './topoMap.js';

function getCurrentLocationInfo(pos) {
  const mw = getMacroWorld();

  // 1. Check all Colonial & Frontier Settlements
  for (const s of mw.settlements) {
    if (Math.abs(pos.x - s.x) <= s.radiusX + 18 && Math.abs(pos.z - s.z) <= s.radiusZ + 18) {
      return { title: s.name, subtitle: s.tierLabel };
    }
  }

  // 2. Check all Native American Villages
  for (const ns of mw.nativeSettlements) {
    if (Math.hypot(pos.x - ns.x, pos.z - ns.z) <= 85) {
      return { title: ns.name, subtitle: `${ns.tribe} · ${ns.tierLabel}` };
    }
  }

  // 3. Check all 10 Exploration Wonders
  for (const lm of mw.landmarks) {
    if (Math.hypot(pos.x - lm.x, pos.z - lm.z) <= 180) {
      return { title: lm.name, subtitle: lm.kind };
    }
  }

  // 4. Check Lakes & Atlantic Harbor
  const lake = mw.queryLake(pos.x, pos.z);
  if (lake && lake.normDist < 1.15) {
    return { title: lake.lake.name, subtitle: lake.lake.kind };
  }
  if (pos.x >= mw.getCoastlineX(pos.z) - 6) {
    return { title: 'Atlantic Coast', subtitle: 'Eastern Seaboard Waters' };
  }

  // 5. Fallback to live Biome + Sub-Biome across the entire 40 km x 25 km Frontier
  const info = mw.samplePoint(pos.x, pos.z);
  return { title: info.biome.name, subtitle: info.subBiome.label };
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
  const topoMap = createTopoMap(controller, npcSim);

  // Live dialogue dependencies bound from main.js (graceful fallback if unbound)
  const dialogueDeps = {
    characterRig: null,
    survivalState: null,
    combat: null,
    npcMemory: createNpcMemoryStore()
  };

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

  // NPC-Initiated Standoff Hooks (Town Marshals, Guards & Armed Locals challenging a drawn firearm!)
  if (npcHydrator) {
    npcHydrator.onStandoffStart = ({ leadEnt, backupEnts = [], patience = 10, maxPatience = 10 }) => {
      if (!npcCard || !leadEnt || controller.isInPortraitMode()) return;
      const session = startNpcStandoffDialogue({
        ent: leadEnt,
        backupCount: backupEnts.length,
        npcSim,
        memoryStore: dialogueDeps.npcMemory,
        playerVisible: getPlayerSnapshot(),
        lighting,
        nowSec: performance.now() * 0.001
      });
      activeDialogue = { ent: leadEnt, session, timer: maxPatience + 6.0 };
      document.body.classList.add('npc-dialogue-active');
      if (npcStandoffLabel) {
        npcStandoffLabel.textContent =
          backupEnts.length > 0
            ? `Standoff · ${backupEnts.length + 1} Guns On You`
            : 'Standoff · Armed Local Watching';
      }
      if (npcStandoffTimer) npcStandoffTimer.textContent = `${patience.toFixed(1)}s`;
      if (npcStandoffFill) npcStandoffFill.style.width = `${Math.max(0, Math.min(100, (patience / maxPatience) * 100))}%`;
      renderDialogueCard(session, leadEnt);
    };

    npcHydrator.onStandoffUpdate = ({ backupCount = 0, patience = 0, maxPatience = 10 }) => {
      if (!activeDialogue?.session?.isStandoff || activeDialogue.session.ended) return;
      activeDialogue.session.backupCount = backupCount;
      activeDialogue.timer = Math.max(activeDialogue.timer, patience + 3.0);
      if (npcStandoffLabel) {
        npcStandoffLabel.textContent =
          backupCount > 0
            ? `Standoff · ${backupCount + 1} Guns On You`
            : 'Standoff · Armed Local Watching';
      }
      if (npcStandoffTimer) npcStandoffTimer.textContent = `${patience.toFixed(1)}s`;
      if (npcStandoffFill) {
        npcStandoffFill.style.width = `${Math.max(0, Math.min(100, (patience / Math.max(0.1, maxPatience)) * 100))}%`;
      }
    };

    npcHydrator.onStandoffEnd = ({ reason, leadEnt, backupCount = 0 }) => {
      if (!activeDialogue?.session?.isStandoff) return;
      if (activeDialogue.session.ended) {
        // Already ended via player clicking [1] or [3]
        if (npcStandoffWrap) npcStandoffWrap.classList.remove('visible');
        if (npcCard) npcCard.classList.remove('standoff-mode');
        return;
      }

      document.body.classList.remove('npc-dialogue-active');
      activeDialogue.session.ended = true;
      activeDialogue.session.choices = [];

      if (reason === 'stood_down') {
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
      hudMode.textContent = 'Mode: Developer Fly (Scroll / [ ] speed, F to exit)';
    } else {
      const viewLabel = controller.gameplayViewMode === 'first_person' ? '1st Person' : '3rd Person';
      hudMode.textContent = `View: ${viewLabel} (V toggle · I satchel · M map)`;
    }
  };

  clickOverlay.addEventListener('click', () => {
    if (controller.isInPortraitMode()) return;
    controller.requestPointerLock();
    clickOverlay.classList.add('hidden');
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
    if (controller.isInPortraitMode() || controller.isTransitioning()) return;
    if (e.code === 'KeyM') {
      topoMap.toggle();
      return;
    }
    if (e.code === 'Escape' && topoMap.isOpen()) {
      topoMap.close();
      return;
    }
    if (topoMap.isOpen()) return;
    if (document.body.classList.contains('modal-active') || document.body.classList.contains('permadeath-active')) return;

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
    bindDialogueSystems({ characterRig = null, survivalState = null, combat = null, npcMemory = null, contractSystem = null, wagonManager = null, stableSystem = null } = {}) {
      if (characterRig) dialogueDeps.characterRig = characterRig;
      if (survivalState) dialogueDeps.survivalState = survivalState;
      if (combat) dialogueDeps.combat = combat;
      if (npcMemory) dialogueDeps.npcMemory = npcMemory;
      if (contractSystem) {
        dialogueDeps.contractSystem = contractSystem;
        topoMap.setContractSystem?.(contractSystem);
      }
      if (wagonManager || stableSystem) {
        topoMap.setPlayerAssets?.({ wagonManager, stableSystem });
      }
    },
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
      }

      const loc = getCurrentLocationInfo(controller.position);
      if (hudTitle && hudTitle.textContent !== loc.title) {
        hudTitle.textContent = loc.title;
      }
      if (hudRegion && hudRegion.textContent !== loc.subtitle) {
        hudRegion.textContent = loc.subtitle;
      }

      const { clock, phase } = lighting.getTimeLabel();
      hudTime.textContent = `${clock} — ${phase}${lighting.paused ? ' (Paused)' : ''}`;
      devTimeVal.textContent = clock;

      if (!isDraggingTime) {
        devTimeSlider.value = lighting.timeHours.toFixed(2);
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

      // Update Active Contract HUD Badge
      const activeJob = dialogueDeps.contractSystem?.getActiveContract?.();
      const hideJob = !activeJob || controller.isInPortraitMode() || controller.devMode || document.body.classList.contains('permadeath-active');
      if (hideJob) {
        contractBadge.style.display = 'none';
      } else {
        contractBadge.style.display = 'block';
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
        }
        const payStr = activeJob.rewardCash > 0 ? ` · Pay $${activeJob.rewardCash}` : '';
        contractBadge.innerHTML =
          `<div style="color:#f0c674;font-weight:700;letter-spacing:0.3px;">📜 ${activeJob.title}${payStr}</div>` +
          `<div style="color:#d6c7ae;font-size:11px;margin-top:2px;">${statusLine}</div>`;
      }

      topoMap.update(dt);
    }
  };
}
