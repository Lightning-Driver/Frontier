// Survival HUD, Satchel/Inventory Modal (I), Campfire Cooking/Resting Modal,
// Interactive Gold Panning Minigame, Frontier Toasts, Wound Vignette & Permadeath Epitaph Screen.

import { describeCharacterAppearance, sanitizeCharacterTraits } from '../character/characterSchema.js';
import { computeOutfitConcealment, formatConcealmentTags } from '../character/clothingSchema.js';
import { computeOutfitInsulation } from '../survival/survivalState.js';
import { GOLD_ITEM_IDS, formatMoney, getItemDef } from '../survival/itemCatalog.js';

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const HOTBAR_SLOTS = [
  { key: '4', label: 'Food',     candidates: ['cooked_steak', 'cooked_pork', 'cooked_small_game', 'baked_beans', 'jerky', 'hardtack', 'salted_pork', 'raw_small_game'], fallbackIcon: '🍞' },
  { key: '5', label: 'Drink',    candidates: ['campfire_coffee', 'canteen_full', 'whiskey'], fallbackIcon: '💧' },
  { key: '6', label: 'Medical',  candidates: ['bandage', 'field_splint', 'warming_salve', 'cooling_compress', 'herbal_poultice', 'laudanum'], fallbackIcon: '🩹' },
  { key: '7', label: 'Flint Kit', candidates: ['camp_kit'], fallbackIcon: '🔥' },
  { key: '8', label: 'Gold Pan', candidates: ['gold_pan'], fallbackIcon: '🪙', infoOnly: true }
];

export function createSurvivalUI({
  survivalState,
  controller,
  characterRig,
  lighting,
  npcSim,
  npcMemory = null,
  campfireSystem,
  goldPanning,
  audio = null
}) {
  // HUD elements
  const hudVitals = document.getElementById('hud-survival');
  const barHp = document.getElementById('sv-bar-hp');
  const barHunger = document.getElementById('sv-bar-hunger');
  const barThirst = document.getElementById('sv-bar-thirst');
  const barStamina = document.getElementById('sv-bar-stamina');
  const valHp = document.getElementById('sv-val-hp');
  const valCash = document.getElementById('sv-val-cash');
  const badgeTemp = document.getElementById('sv-badge-temp');
  const badgeBleed = document.getElementById('sv-badge-bleed');
  const badgeFire = document.getElementById('sv-badge-fire');
  const badgeWet = document.getElementById('sv-badge-wet');
  const badgeFrost = document.getElementById('sv-badge-frost');
  const badgeHeat = document.getElementById('sv-badge-heat');
  const badgeInjury = document.getElementById('sv-badge-injury');
  const hotbarEl = document.getElementById('hud-hotbar');
  const vignetteEl = document.getElementById('wound-vignette');
  const climateVignetteEl = document.getElementById('climate-vignette');
  const toastHost = document.getElementById('frontier-toasts');

  // Modals
  const satchelModal = document.getElementById('satchel-modal');
  const campfireModal = document.getElementById('campfire-modal');
  const panningPanel = document.getElementById('panning-minigame');
  const deathOverlay = document.getElementById('permadeath-overlay');

  let satchelOpen = false;
  let campfireOpen = false;
  let activeCampfireRef = null;
  let campfireRefreshAccum = 0;

  // Gold panning minigame state
  let panState = null;

  // =========================================================================
  // 1. Toast Notifications
  // =========================================================================

  function showToast(message, tone = 'info') {
    if (!toastHost) return;
    const item = el('div', `frontier-toast toast-${tone}`, message);
    toastHost.appendChild(item);
    requestAnimationFrame(() => item.classList.add('visible'));
    setTimeout(() => {
      item.classList.remove('visible');
      setTimeout(() => item.remove(), 260);
    }, 3600);
  }

  survivalState.onToast = showToast;

  // =========================================================================
  // 2. Quick-Use Hotbar ([1]-[5] when NOT in Dev Mode)
  // =========================================================================

  const hotbarSlotEls = [];
  if (hotbarEl) {
    hotbarEl.innerHTML = '';
    for (let i = 0; i < HOTBAR_SLOTS.length; i++) {
      const slot = HOTBAR_SLOTS[i];
      const btn = el('button', 'hotbar-slot');
      btn.type = 'button';
      const kbd = el('span', 'hotbar-key', slot.key);
      const ico = el('span', 'hotbar-icon', slot.fallbackIcon);
      const qty = el('span', 'hotbar-qty', '0');
      const lbl = el('span', 'hotbar-lbl', slot.label);
      btn.append(kbd, ico, qty, lbl);
      btn.addEventListener('click', () => triggerHotbarSlot(i));
      hotbarEl.appendChild(btn);
      hotbarSlotEls.push({ btn, ico, qty, lbl, slot });
    }
  }

  function resolveHotbarItem(slot) {
    for (const id of slot.candidates) {
      if (survivalState.hasItem(id, 1)) return id;
    }
    return null;
  }

  let roughShavePanelOpen = false;

  function applyRoughKnifeTrim(kind, { byCampfire = false } = {}) {
    if (!survivalState.hasItem('hunting_knife', 1)) {
      showToast('You need a Frontier Bowie Knife ($6 at any General Store) for a rough field shave.', 'info');
      return false;
    }
    const cur = sanitizeCharacterTraits(characterRig.traits);
    let patch = null;
    let msg = '';
    let nickDmg = 0;

    if (kind === 'stubble') {
      if (cur.beardStyle === 'stubble') {
        showToast('Your jaw is already hacked down to rough stubble.', 'info');
        return false;
      }
      patch = { beardStyle: 'stubble' };
      msg = 'Hacked your beard down to rough trail stubble with your Bowie knife.';
    } else if (kind === 'clean') {
      if (cur.beardStyle === 'none') {
        showToast('Your face is already clean-shaven.', 'info');
        return false;
      }
      patch = { beardStyle: 'none' };
      nickDmg = byCampfire ? 1 : 3;
      msg = byCampfire
        ? 'Scraped a rough clean-shave by firelight (-1 HP nick). Witnesses will look twice!'
        : 'Dry-shaved with your Bowie knife — stung like fire (-3 HP nick), but your jaw is bare!';
    } else if (kind === 'hair_shag') {
      patch = { hairStyle: cur.hairStyle === 'messy_shag' ? 'buzz' : 'messy_shag' };
      msg = patch.hairStyle === 'buzz'
        ? 'Hacked your hair down to a rough close buzz with your Bowie knife.'
        : 'Chopped your hair into a rough frontier shag with your Bowie knife.';
    } else if (kind === 'hair_bald') {
      patch = { hairStyle: 'bald' };
      nickDmg = byCampfire ? 1 : 2;
      msg = `Scraped your scalp bare with your Bowie knife (-${nickDmg} HP nick).`;
    }
    if (!patch) return false;

    characterRig.applyTraits(sanitizeCharacterTraits({ ...cur, ...patch }));
    if (nickDmg > 0 && survivalState.health > nickDmg + 2) {
      survivalState.health = Math.max(1, survivalState.health - nickDmg);
      survivalState.damageFlash = Math.max(survivalState.damageFlash, 0.35);
      audio?.foley?.playHurtSound?.();
    }
    showToast(msg, 'warm');
    if (satchelOpen) renderSatchel();
    if (campfireOpen) renderCampfire();
    return true;
  }

  function executeItemUseNow(itemId) {
    const res = survivalState.useItem(itemId, {
      onPitchCampfire: () => campfireSystem.pitchCampfireInFront(controller)
    });
    if (!res.ok) {
      showToast(res.reason || 'Cannot use that right now.', 'danger');
      return false;
    }
    if (res.sound) audio?.foley?.playConsumeSound?.(res.sound);
    if (res.item) {
      showToast(`Used ${res.item.name}`, 'good');
    }
    refreshHotbar();
    if (satchelOpen) renderSatchel();
    return true;
  }

  function useInventoryItem(itemId) {
    const def = getItemDef(itemId);
    if (!def) return false;
    if (def.action === 'rough_shave') {
      roughShavePanelOpen = !roughShavePanelOpen;
      if (satchelOpen) renderSatchel();
      return true;
    }
    if (!survivalState.hasItem(itemId, 1)) {
      showToast('Out of stock.', 'danger');
      return false;
    }

    // Pre-validate campfire requirements before kneeling to strike flint
    if (def.action === 'pitch_campfire') {
      if (survivalState.getItemCount('wood_branch') < 2) {
        showToast('Need 2× Deadfall Branches to start a fire — forage [E] near trees or riverbanks!', 'danger');
        return false;
      }
      if (controller.isMounted || controller.activeWagon) {
        showToast('Dismount before pitching a campfire.', 'info');
        return false;
      }
      if (satchelOpen) closeSatchel({ relock: true });
      controller.startAction('campfire_pitch', {
        duration: 1.45,
        label: 'Striking Flint & Lighting Campfire',
        upperBodyOnly: false,
        lockMovement: true,
        cancellable: true,
        gazeFollow: 0.88,
        onComplete: () => executeItemUseNow(itemId),
        onCancel: () => showToast('Stopped lighting campfire.', 'info')
      });
      return true;
    }

    // Choose realistic timed action animation per item type (cancellable on sprint/aim without losing item!)
    let animId = 'eat';
    let duration = 1.0;
    let label = `Using ${def.shortName || def.name}`;
    let upperBodyOnly = true;
    let lockMovement = false;
    let slowWalk = false;
    let gazeFollow = 0.55;

    if (itemId === 'field_splint') {
      animId = 'splint';
      duration = 2.0;
      label = 'Binding Leg Splint';
      upperBodyOnly = false;
      lockMovement = true;
      gazeFollow = 0.86;
    } else if (def.category === 'medical') {
      animId = itemId === 'warming_salve' ? 'salve' : (itemId === 'herbal_poultice' ? 'poultice' : 'bandage');
      duration = itemId === 'laudanum' ? 1.25 : 1.65;
      label = itemId === 'laudanum' ? 'Taking Apothecary Tonic' : `Applying ${def.shortName || def.name}`;
      upperBodyOnly = true;
      slowWalk = true;
      gazeFollow = itemId === 'laudanum' ? 0.65 : 0.72;
      if (itemId === 'laudanum') animId = 'drink';
    } else if (def.category === 'drink') {
      animId = 'drink';
      duration = 1.05;
      label = `Drinking ${def.shortName || def.name}`;
      upperBodyOnly = true;
      gazeFollow = 0.66;
    } else if (def.category === 'food') {
      animId = 'eat';
      duration = 1.05;
      label = `Eating ${def.shortName || def.name}`;
      upperBodyOnly = true;
      gazeFollow = 0.44;
    }

    if (satchelOpen) closeSatchel({ relock: true });
    const started = controller.startAction(animId, {
      duration,
      label,
      upperBodyOnly,
      lockMovement,
      slowWalk,
      cancellable: true,
      gazeFollow,
      onComplete: () => executeItemUseNow(itemId),
      onCancel: () => showToast(`Cancelled ${label.toLowerCase()}.`, 'info')
    });
    return started;
  }

  function triggerHotbarSlot(index) {
    if (survivalState.isDead || controller.isInPortraitMode()) return;
    const slot = HOTBAR_SLOTS[index];
    if (!slot) return;
    const itemId = resolveHotbarItem(slot);
    if (slot.infoOnly) {
      if (!itemId) {
        showToast('Buy an Iron Gold Pan ($8) at any General Store counter to pan rivers!', 'info');
      } else {
        const spot = goldPanning.queryPanningSpot(controller.position);
        if (spot) startPanning(spot);
        else showToast('Walk to a river bank or ◈ Gold Claim on the Map (M) and press E to pan!', 'info');
      }
      return;
    }
    if (!itemId) {
      if (index === 1) {
        const waterSrc = goldPanning.queryFreshWaterSource(controller.position);
        if (waterSrc && survivalState.refillCanteen(waterSrc.name)) {
          audio?.foley?.playConsumeSound?.('drink');
          refreshHotbar();
          return;
        }
      }
      showToast(`No ${slot.label.toLowerCase()} in satchel — visit an Outfitter or General Store.`, 'info');
      return;
    }
    useInventoryItem(itemId);
  }

  function refreshHotbar() {
    for (let i = 0; i < hotbarSlotEls.length; i++) {
      const entry = hotbarSlotEls[i];
      const itemId = resolveHotbarItem(entry.slot);
      if (itemId) {
        const def = getItemDef(itemId);
        const count = survivalState.getItemCount(itemId);
        entry.ico.textContent = def.icon;
        entry.qty.textContent = def.unique ? '✓' : String(count);
        entry.lbl.textContent = def.shortName || entry.slot.label;
        entry.btn.classList.remove('empty');
      } else {
        entry.ico.textContent = entry.slot.fallbackIcon;
        entry.qty.textContent = '0';
        entry.lbl.textContent = entry.slot.label;
        entry.btn.classList.add('empty');
      }
    }
  }

  // =========================================================================
  // 3. Satchel / Inventory Modal (Press I)
  // =========================================================================

  function isNearHorse() {
    if (controller.isMounted) return true;
    if (!controller.horsePosition) return false;
    return Math.hypot(
      controller.position.x - controller.horsePosition.x,
      controller.position.z - controller.horsePosition.z
    ) <= 6.0;
  }

  function renderSatchel() {
    if (!satchelModal || !satchelOpen) return;
    satchelModal.innerHTML = '';

    const nearHorse = isNearHorse();
    const dlg = el('div', 'frontier-dialog');
    const head = el('div', 'frontier-dialog-head');
    const tWrap = el('div');
    const t = sanitizeCharacterTraits(characterRig.traits);
    tWrap.append(
      el('h2', '', `${t.name}'s Packs & Carry Rig`),
      el('div', 'frontier-dialog-sub', `Day ${Math.floor(survivalState.daysSurvived)} · ${(survivalState.distanceTraveled / 1000).toFixed(2)} km traveled · Cash: ${formatMoney(survivalState.cash)}`)
    );
    const closeBtn = el('button', 'topo-btn', 'Close (I / Esc)');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => closeSatchel());
    head.append(tWrap, closeBtn);

    const body = el('div', 'frontier-dialog-body');

    // Condition & Insulation Summary
    const tempInfo = survivalState.getTemperatureStatus();
    const insul = computeOutfitInsulation(t.outfit);
    const goldVal = survivalState.getTotalGoldValue();
    const statStrip = el('div', 'satchel-status-strip');
    statStrip.innerHTML =
      `<span><strong>HP:</strong> ${Math.round(survivalState.health)}/100</span>` +
      `<span><strong>Hunger:</strong> ${Math.round(survivalState.hunger)}%</span>` +
      `<span><strong>Thirst:</strong> ${Math.round(survivalState.thirst)}%</span>` +
      `<span><strong>Temp:</strong> <em style="color:${tempInfo.color}">${tempInfo.label}</em> (Warmth ${insul})</span>` +
      `<span><strong>Panned Gold:</strong> ${formatMoney(goldVal)}</span>`;
    body.appendChild(statStrip);

    // Physical Carry Gear & Firearm Locations Strip (with customizable Right/Left/Dual Hip Holster!)
    const fmtGun = (id) => (id ? (getItemDef(id)?.shortName || id) : 'Empty');
    const handLabel = survivalState.isDualWielding()
      ? 'Dual Revolvers'
      : fmtGun(survivalState.handWeapon);
    let holsterLabel = '<em>None ($8)</em>';
    if (survivalState.holsterCount >= 2) {
      holsterLabel = `R: ${fmtGun(survivalState.holsterWeapon)} · L: ${fmtGun(survivalState.leftHolsterWeapon)}`;
    } else if (survivalState.holsterCount === 1) {
      const sideTag = survivalState.holsterSide === 'left' ? 'Left Hip' : 'Right Hip';
      const stowed = survivalState.holsterSide === 'left' ? survivalState.leftHolsterWeapon : survivalState.holsterWeapon;
      holsterLabel = `${sideTag}: ${fmtGun(stowed)}`;
    }
    const rigStrip = el('div', 'satchel-status-strip');
    rigStrip.innerHTML =
      `<span><strong>Hands:</strong> ${handLabel}</span>` +
      `<span><strong>Holster:</strong> ${holsterLabel}</span>` +
      `<span><strong>Back Sling:</strong> ${survivalState.hasSling ? fmtGun(survivalState.slingWeapon) : '<em>None ($6)</em>'}</span>` +
      `<span><strong>Horse Scabbard:</strong> ${survivalState.hasScabbard ? fmtGun(survivalState.scabbardWeapon) : '<em>None ($12)</em>'}</span>`;
    if (survivalState.holsterCount === 1) {
      const flipBtn = el('button', 'frontier-buy-btn', `Switch to ${survivalState.holsterSide === 'left' ? 'Right' : 'Left'} Hip`);
      flipBtn.type = 'button';
      flipBtn.style.marginLeft = 'auto';
      flipBtn.addEventListener('click', () => {
        const next = survivalState.holsterSide === 'left' ? 'right' : 'left';
        survivalState.setHolsterSide(next);
        showToast(`Moved Leather Holster to your ${next === 'left' ? 'Left' : 'Right'} Hip.`, 'info');
        renderSatchel();
      });
      rigStrip.appendChild(flipBtn);
    }
    body.appendChild(rigStrip);

    // Witness Identity & Frontier Reputation Card ("How the Frontier Describes You")
    const witnessDesc = describeCharacterAppearance(t);
    const hiddenTags = formatConcealmentTags(computeOutfitConcealment(t.outfit));
    const activeReports = npcMemory?.reports?.filter((r) => !r.resolved) || [];
    const totalBounty = activeReports.reduce((sum, r) => sum + (r.bounty || 0), 0);
    const idBox = el('div', 'frontier-tip-box');
    idBox.innerHTML =
      `<strong>How Witnesses Describe You:</strong> ${witnessDesc}` +
      (hiddenTags.length > 0 ? ` <span style="color:#a6ebb4;">(Concealed: ${hiddenTags.join(', ')})</span>` : '') +
      `<br /><strong>Frontier Standing:</strong> ` +
      (totalBounty > 0
        ? `<span style="color:#ff988a;">${activeReports.length} Active Witness Report(s) · $${totalBounty} Regional Bounty</span>`
        : `<span style="color:#a6ebb4;">Clean Record</span>`) +
      ` · Contracts: <strong>${survivalState.contractsCompleted || 0}</strong> · Drover Prestige: <strong>${survivalState.droverPrestige ?? 10}</strong> · Places Discovered: <strong>${survivalState.discoveredLocations?.size || 1}</strong>`;
    body.appendChild(idBox);

    // --- Natural Field First Aid & Triage Crafting Panel ---
    const nearWater = Boolean(goldPanning?.queryFreshWaterSource?.(controller.position));
    const branches = survivalState.getItemCount('wood_branch');
    const herbs = survivalState.getItemCount('wild_herbs');
    const bandages = survivalState.getItemCount('bandage');
    const hasKnife = survivalState.hasItem('hunting_knife');
    const hasTallow = survivalState.getItemCount('salted_pork') > 0 || survivalState.getItemCount('raw_steak') > 0;
    const hasWater = nearWater || survivalState.hasItem('canteen_full');

    const triageSec = el('div', 'frontier-tip-box');
    const woundsList = [];
    if (survivalState.bleeding > 0) woundsList.push(`🩸 Bleeding (${survivalState.bleeding.toFixed(1)}/s)`);
    if (survivalState.legFracture > 0) woundsList.push(survivalState.legSplinted ? `🦴 Leg Splinted (${Math.round(survivalState.legFracture)}%)` : `🦴 Leg Fractured (${Math.round(survivalState.legFracture)}%)`);
    if (survivalState.armInjury > 0) woundsList.push(`💪 Arm Trauma (${Math.round(survivalState.armInjury)}%)`);
    if (survivalState.bulletLodged) woundsList.push('⚫ Lodged Lead (HP capped at 65)');
    if (survivalState.getMaxFrostbite() >= 15) {
      const fb = survivalState.frostbite;
      const parts = ['head', 'hands', 'torso', 'feet'].filter((k) => fb[k] >= 15).map((k) => `${k[0].toUpperCase() + k.slice(1)} ${Math.round(fb[k])}%`);
      woundsList.push(`❄️ Frostbite: ${parts.join(', ')}`);
    }
    if (survivalState.heatExhaustion >= 25) woundsList.push(`☀️ Heatstroke (${Math.round(survivalState.heatExhaustion)}%)`);
    if (survivalState.wetness >= 22) woundsList.push(`💧 Wet (${Math.round(survivalState.wetness)}%)`);

    const tHead = el('div');
    tHead.innerHTML =
      `<strong>Field First Aid &amp; Natural Triage</strong> · Branches: <strong>${branches}</strong> · Wild Herbs: <strong>${herbs}</strong>` +
      `<br /><span style="color:${woundsList.length ? '#ffb6a8' : '#a6ebb4'};">${woundsList.length ? woundsList.join(' · ') : '✓ No active trauma, frostbite, or heatstroke.'}</span>`;
    triageSec.appendChild(tHead);

    const tGrid = el('div', 'triage-grid');
    const addRecipeBtn = (title, reqText, recipeId, enabled) => {
      const btn = el('button', `frontier-buy-btn${enabled ? ' primary' : ''}`);
      btn.type = 'button';
      btn.disabled = !enabled;
      btn.style.textAlign = 'left';
      btn.style.padding = '7px 9px';
      btn.innerHTML = `<div style="font-weight:700;font-size:11.5px;">${title}</div><div style="font-size:10px;opacity:0.85;">${reqText}</div>`;
      btn.addEventListener('click', () => {
        if (recipeId === 'extract_bullet') {
          if (satchelOpen) closeSatchel({ relock: true });
          controller.startAction('extract_bullet', {
            duration: 2.1,
            label: 'Extracting Lodged Bullet',
            upperBodyOnly: false,
            lockMovement: true,
            cancellable: true,
            gazeFollow: 0.88,
            onComplete: () => {
              const res = survivalState.craftFirstAid('extract_bullet', { nearCampfire: survivalState.nearCampfire, nearWater });
              if (res.ok) {
                if (res.hurt) audio?.foley?.playHurtSound?.();
                showToast(res.msg, res.hurt ? 'warn' : 'good');
                refreshHotbar();
              } else {
                showToast(res.reason, 'danger');
              }
            },
            onCancel: () => showToast('Stopped bullet extraction.', 'info')
          });
          return;
        }
        const res = survivalState.craftFirstAid(recipeId, { nearCampfire: survivalState.nearCampfire, nearWater });
        if (res.ok) {
          if (res.hurt) audio?.foley?.playHurtSound?.();
          else audio?.foley?.playConsumeSound?.('bandage');
          showToast(res.msg, res.hurt ? 'warn' : 'good');
          refreshHotbar();
          renderSatchel();
        } else {
          showToast(res.reason, 'danger');
        }
      });
      tGrid.appendChild(btn);
    };

    addRecipeBtn('🪵 Craft Field Splint', '1 Branch + 1 Bandage', 'field_splint', branches >= 1 && bandages >= 1);
    if (!survivalState.hasItem('wooden_crutch')) {
      addRecipeBtn('🦯 Carve Trail Crutch', '2 Branches + Bowie Knife', 'wooden_crutch', branches >= 2 && hasKnife);
    }
    addRecipeBtn('🌿 Yarrow Poultice', survivalState.nearCampfire ? '2 Herbs → ×2 by Fire' : '2 Wild Herbs', 'herbal_poultice', herbs >= 2);
    addRecipeBtn('🧴 Warming Salve', '1 Herb + Raw Pork/Steak', 'warming_salve', herbs >= 1 && hasTallow);
    addRecipeBtn('💧 Cooling Compress', '1 Herb + River/Canteen', 'cooling_compress', herbs >= 1 && hasWater);
    if (survivalState.bulletLodged) {
      addRecipeBtn(
        '🔪 Dig Out Lodged Bullet',
        survivalState.whiskeyNumbTimer > 0 ? 'Bowie Knife (-3 HP, Numbed)' : 'Bowie Knife (-9 HP, Drink Whiskey to numb)',
        'extract_bullet',
        hasKnife && survivalState.health > (survivalState.whiskeyNumbTimer > 0 ? 5 : 11)
      );
    }
    triageSec.appendChild(tGrid);
    body.appendChild(triageSec);

    // --- Section 1: On Your Person (Pockets + Worn Trail Pack) ---
    const pHeader = el('div', 'frontier-assayer-banner');
    const pLeft = el('div');
    pLeft.append(
      el('div', 'frontier-assayer-title', survivalState.playerPacks > 0
        ? `🎒 Worn Trail Pack + Pockets (${survivalState.getPlayerUsedSlots().toFixed(1)} / ${survivalState.getPlayerSlotCapacity().toFixed(0)} load)`
        : `Coat & Trouser Pockets (${survivalState.getPlayerUsedSlots().toFixed(1)} / ${survivalState.getPlayerSlotCapacity().toFixed(0)} load)`),
      el('div', 'frontier-assayer-sub', survivalState.playerPacks > 0
        ? 'Your physical Trail Pack is strapped to your back. You can move this same pack onto your horse.'
        : 'No Trail Pack worn! Buy a Canvas Trail Pack ($10) at any General Store — or wear one from your horse.')
    );
    const pActions = el('div', 'frontier-dialog-actions');
    if (survivalState.playerPacks > 0) {
      const toHorsePackBtn = el('button', 'frontier-buy-btn', nearHorse ? 'Strap Pack onto Horse →' : 'Walk to Horse to Move Pack');
      toHorsePackBtn.type = 'button';
      toHorsePackBtn.disabled = !nearHorse || survivalState.horsePacks >= 2;
      toHorsePackBtn.addEventListener('click', () => {
        const res = survivalState.movePackToHorse();
        if (res.ok) {
          showToast('Strapped your Trail Pack onto your horse’s saddle!', 'good');
          renderSatchel();
        } else {
          showToast(res.reason, 'danger');
        }
      });
      pActions.appendChild(toHorsePackBtn);
    }
    pHeader.append(pLeft, pActions);
    body.appendChild(pHeader);

    const grid = el('div', 'frontier-item-grid');
    let countShown = 0;
    for (const [id, qty] of survivalState.inventory.entries()) {
      if (qty <= 0) continue;
      const def = getItemDef(id);
      if (!def) continue;
      countShown++;
      const isGold = GOLD_ITEM_IDS.includes(id);

      const card = el('div', `frontier-item-card${isGold ? ' gold-card' : ''}`);
      const top = el('div', 'frontier-item-top');
      top.append(
        el('div', 'frontier-item-name', `${def.icon} ${def.name}`),
        el('div', 'frontier-item-price', def.unique ? 'Owned' : `×${qty}`)
      );
      const desc = el('div', 'frontier-item-desc', def.description);
      const foot = el('div', 'frontier-item-foot');
      foot.appendChild(el('span', 'frontier-item-owned', isGold ? `Assayer: ${formatMoney(def.sellPrice * qty)}` : `${def.category}`));

      const btnWrap = el('div', 'frontier-dialog-actions');
      if (def.usable) {
        const useLbl = def.action === 'pitch_campfire' ? 'Pitch Fire' : (def.action === 'rough_shave' ? 'Rough Shave' : 'Use');
        const useBtn = el('button', 'frontier-buy-btn', useLbl);
        useBtn.type = 'button';
        useBtn.addEventListener('click', () => {
          const ok = useInventoryItem(id);
          if (ok && def.action === 'pitch_campfire') closeSatchel();
        });
        btnWrap.appendChild(useBtn);
      }
      if (nearHorse && survivalState.horsePacks > 0) {
        const moveBtn = el('button', 'frontier-buy-btn', '→ Horse');
        moveBtn.type = 'button';
        moveBtn.addEventListener('click', () => {
          const res = survivalState.transferItemToHorse(id, def.category === 'ammo' ? qty : 1);
          if (res.ok) renderSatchel();
          else showToast(res.reason, 'danger');
        });
        btnWrap.appendChild(moveBtn);
      }
      foot.appendChild(btnWrap);

      card.append(top, desc, foot);
      grid.appendChild(card);
    }

    if (countShown === 0) {
      body.appendChild(el('div', 'frontier-tip-box', 'Your pockets & pack are empty. Visit the General Store counter in Port Merrick to buy a Trail Pack ($10), provisions, a Gold Pan, or a Holster & Firearm!'));
    } else {
      body.appendChild(grid);
    }

    if (roughShavePanelOpen && survivalState.hasItem('hunting_knife', 1)) {
      const shaveBox = el('div', 'frontier-assayer-banner');
      shaveBox.style.marginTop = '10px';
      const sLeft = el('div');
      sLeft.append(
        el('div', 'frontier-assayer-title', '🔪 Rough Field Shave (Frontier Bowie Knife)'),
        el('div', 'frontier-assayer-sub', 'Crude camp trims only — dry shaving nicks your skin (-3 HP; -1 HP by a campfire). Visit a town Barber Shop for styled cuts.')
      );
      const sBtns = el('div', 'frontier-dialog-actions');
      const bStubble = el('button', 'frontier-buy-btn', 'Hack to Stubble');
      bStubble.type = 'button';
      bStubble.addEventListener('click', () => applyRoughKnifeTrim('stubble', { byCampfire: survivalState.nearCampfire }));
      const bClean = el('button', 'frontier-buy-btn', 'Rough Clean-Shave');
      bClean.type = 'button';
      bClean.addEventListener('click', () => applyRoughKnifeTrim('clean', { byCampfire: survivalState.nearCampfire }));
      const bHair = el('button', 'frontier-buy-btn', 'Hack Hair Short');
      bHair.type = 'button';
      bHair.addEventListener('click', () => applyRoughKnifeTrim('hair_shag', { byCampfire: survivalState.nearCampfire }));
      const bBald = el('button', 'frontier-buy-btn', 'Shave Scalp Bare');
      bBald.type = 'button';
      bBald.addEventListener('click', () => applyRoughKnifeTrim('hair_bald', { byCampfire: survivalState.nearCampfire }));
      sBtns.append(bStubble, bClean, bHair, bBald);
      shaveBox.append(sLeft, sBtns);
      body.appendChild(shaveBox);
    }

    // --- Section 2: Horse Saddle Trail Packs (0..2 Packs) ---
    const hHeader = el('div', 'frontier-assayer-banner');
    const hLeft = el('div');
    hLeft.append(
      el('div', 'frontier-assayer-title', `🐎 Horse Saddle Packs: ${survivalState.horsePacks}/2 (${survivalState.getHorseUsedSlots()} / ${survivalState.getHorseSlotCapacity()} slots)`),
      el('div', 'frontier-assayer-sub', nearHorse
        ? (survivalState.horsePacks > 0
          ? 'Standing beside your horse — transfer supplies freely or lift a pack onto your back.'
          : 'No Trail Packs strapped to your horse yet. Buy an extra Trail Pack ($10) or move your worn pack onto the saddle.')
        : 'Walk beside or mount your horse (or press G to whistle) to access horse saddle packs & scabbard.')
    );
    const hActions = el('div', 'frontier-dialog-actions');
    if (survivalState.horsePacks > 0 && survivalState.playerPacks < 1) {
      const wearBtn = el('button', 'frontier-buy-btn primary', nearHorse ? '← Wear Pack on Back' : 'Walk to Horse');
      wearBtn.type = 'button';
      wearBtn.disabled = !nearHorse;
      wearBtn.addEventListener('click', () => {
        const res = survivalState.wearPackFromHorse();
        if (res.ok) {
          showToast('Lifted a Trail Pack off your horse onto your back!', 'good');
          renderSatchel();
        } else {
          showToast(res.reason, 'danger');
        }
      });
      hActions.appendChild(wearBtn);
    }
    hHeader.append(hLeft, hActions);
    body.appendChild(hHeader);

    if (survivalState.horsePacks > 0) {
      const hGrid = el('div', 'frontier-item-grid');
      let hShown = 0;
      for (const [id, qty] of survivalState.horseInventory.entries()) {
        if (qty <= 0) continue;
        const def = getItemDef(id);
        if (!def) continue;
        hShown++;
        const card = el('div', `frontier-item-card${GOLD_ITEM_IDS.includes(id) ? ' gold-card' : ''}`);
        const top = el('div', 'frontier-item-top');
        top.append(
          el('div', 'frontier-item-name', `${def.icon} ${def.name}`),
          el('div', 'frontier-item-price', `×${qty}`)
        );
        const foot = el('div', 'frontier-item-foot');
        foot.appendChild(el('span', 'frontier-item-owned', 'In Horse Saddle Pack'));
        const takeBtn = el('button', 'frontier-buy-btn', nearHorse ? '← Take' : 'Too Far');
        takeBtn.type = 'button';
        takeBtn.disabled = !nearHorse;
        takeBtn.addEventListener('click', () => {
          const res = survivalState.transferItemFromHorse(id, def.category === 'ammo' ? qty : 1);
          if (res.ok) {
            refreshHotbar();
            renderSatchel();
          } else {
            showToast(res.reason, 'danger');
          }
        });
        foot.appendChild(takeBtn);
        card.append(top, foot);
        hGrid.appendChild(card);
      }
      if (hShown > 0) {
        body.appendChild(hGrid);
      }
    }

    // 3. Nearby Owned / Rented Wagon Cargo Section (when parked near or riding your wagon!)
    const nearWagon = survivalState.getNearbyAccessibleWagon?.();
    if (nearWagon) {
      const wCap = nearWagon.getCargoSlotCapacity();
      const wUsed = nearWagon.getCargoUsedSlots();
      const wMaxPacks = nearWagon.spec?.maxPacks || 4;
      const wHeader = el('div', 'frontier-assayer-box');
      wHeader.style.marginTop = '12px';
      const wLeft = el('div');
      const ownTag = nearWagon.isRented ? 'Rented' : 'Owned';
      wLeft.append(
        el('div', 'frontier-assayer-title', `🛞 ${nearWagon.spec?.name || 'Wagon'} (${ownTag} · ${nearWagon.cargoPacks}/${wMaxPacks} Packs · ${wUsed.toFixed(1)}/${wCap.toFixed(0)} load)`),
        el('div', 'frontier-assayer-sub', 'Extra Trail Packs can be loaded into your wagon bed for bulk frontier hauls.')
      );
      const wActions = el('div', 'frontier-dialog-actions');
      if (survivalState.playerPacks > 0 && nearWagon.cargoPacks < wMaxPacks) {
        const loadBtn = el('button', 'frontier-buy-btn', 'Load Back Pack →');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', () => {
          const res = survivalState.movePackToWagon(nearWagon, 'player');
          if (res.ok) { showToast('Loaded Trail Pack into wagon!', 'good'); renderSatchel(); }
          else showToast(res.reason, 'danger');
        });
        wActions.appendChild(loadBtn);
      }
      if (survivalState.horsePacks > 0 && nearWagon.cargoPacks < wMaxPacks) {
        const loadHBtn = el('button', 'frontier-buy-btn', 'Load Horse Pack →');
        loadHBtn.type = 'button';
        loadHBtn.addEventListener('click', () => {
          const res = survivalState.movePackToWagon(nearWagon, 'horse');
          if (res.ok) { showToast('Moved horse pack into wagon!', 'good'); renderSatchel(); }
          else showToast(res.reason, 'danger');
        });
        wActions.appendChild(loadHBtn);
      }
      if (nearWagon.cargoPacks > 0 && survivalState.playerPacks < 1) {
        const takePBtn = el('button', 'frontier-buy-btn', '← Wear Pack');
        takePBtn.type = 'button';
        takePBtn.addEventListener('click', () => {
          const res = survivalState.takePackFromWagon(nearWagon, 'player');
          if (res.ok) { showToast('Took Trail Pack from wagon onto your back!', 'good'); renderSatchel(); }
          else showToast(res.reason, 'danger');
        });
        wActions.appendChild(takePBtn);
      }
      wHeader.append(wLeft, wActions);
      body.appendChild(wHeader);

      // Quick "Stow to Wagon" strip for on-person items if wagon has space
      if (nearWagon.cargoPacks > 0 && survivalState.inventory.size > 0) {
        const stowRow = el('div', 'frontier-dialog-actions');
        stowRow.style.marginTop = '6px';
        stowRow.style.flexWrap = 'wrap';
        for (const [id, qty] of survivalState.inventory.entries()) {
          if (qty <= 0) continue;
          const def = getItemDef(id);
          if (!def) continue;
          const btn = el('button', 'frontier-buy-btn', `Stow ${def.icon} ${def.shortName} →`);
          btn.type = 'button';
          btn.addEventListener('click', () => {
            const res = survivalState.transferItemToWagon(nearWagon, id, def.category === 'ammo' ? qty : 1);
            if (res.ok) { refreshHotbar(); renderSatchel(); }
            else showToast(res.reason, 'danger');
          });
          stowRow.appendChild(btn);
        }
        body.appendChild(stowRow);
      }

      if (nearWagon.cargoPacks > 0 && nearWagon.cargoInventory.size > 0) {
        const wGrid = el('div', 'frontier-item-grid');
        for (const [id, qty] of nearWagon.cargoInventory.entries()) {
          if (qty <= 0) continue;
          const def = getItemDef(id);
          if (!def) continue;
          const card = el('div', `frontier-item-card${GOLD_ITEM_IDS.includes(id) ? ' gold-card' : ''}`);
          const top = el('div', 'frontier-item-top');
          top.append(el('div', 'frontier-item-name', `${def.icon} ${def.name}`), el('div', 'frontier-item-price', `×${qty}`));
          const foot = el('div', 'frontier-item-foot');
          foot.appendChild(el('span', 'frontier-item-owned', 'In Wagon Cargo'));
          const takeBtn = el('button', 'frontier-buy-btn', '← Take');
          takeBtn.type = 'button';
          takeBtn.addEventListener('click', () => {
            const res = survivalState.transferItemFromWagon(nearWagon, id, def.category === 'ammo' ? qty : 1);
            if (res.ok) { refreshHotbar(); renderSatchel(); }
            else showToast(res.reason, 'danger');
          });
          foot.appendChild(takeBtn);
          card.append(top, foot);
          wGrid.appendChild(card);
        }
        body.appendChild(wGrid);
      }
    }

    const foot = el('div', 'frontier-dialog-foot', 'Firearms [1] Holster · [2] Back · [3] Scabbard · [X] Stow | Hotbar [4]-[8]: Food · Drink · Medical · Camp Kit · Gold Pan');
    dlg.append(head, body, foot);
    satchelModal.appendChild(dlg);
  }

  function openSatchel() {
    if (satchelOpen || survivalState.isDead || controller.isInPortraitMode()) return;
    closeCampfire({ relock: false });
    satchelOpen = true;
    if (document.pointerLockElement) document.exitPointerLock?.();
    controller.keys?.clear();
    satchelModal.classList.add('visible');
    satchelModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-active');
    renderSatchel();
  }

  function closeSatchel({ relock = true } = {}) {
    if (!satchelOpen) return;
    satchelOpen = false;
    satchelModal.classList.remove('visible');
    satchelModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-active');
    if (relock && !controller.isInPortraitMode() && !survivalState.isDead) {
      controller.requestPointerLock();
    }
  }

  if (satchelModal) {
    satchelModal.addEventListener('click', (e) => {
      if (e.target === satchelModal) closeSatchel();
    });
  }

  // =========================================================================
  // 4. Campfire Cooking & Resting Modal (Press E near any campfire)
  // =========================================================================

  function renderCampfire() {
    if (!campfireModal || !campfireOpen) return;
    const fire = activeCampfireRef || campfireSystem.getNearestCampfire(controller.position, 4.2);
    activeCampfireRef = fire;
    campfireModal.innerHTML = '';

    const dlg = el('div', 'frontier-dialog compact');
    const head = el('div', 'frontier-dialog-head');
    const tWrap = el('div');
    const { clock, phase } = lighting.getTimeLabel();
    tWrap.append(
      el('h2', '', '🔥 Frontier Campfire'),
      el('div', 'frontier-dialog-sub', `Real-Time Cooking & Shelter · ${clock} (${phase}) · Health ${Math.round(survivalState.health)}/100`)
    );
    const headBtns = el('div', 'frontier-dialog-actions');
    const watchBtn = el('button', 'topo-btn', 'Watch Fire (Esc)');
    watchBtn.type = 'button';
    watchBtn.addEventListener('click', () => closeCampfire());
    headBtns.append(watchBtn);
    head.append(tWrap, headBtns);

    const body = el('div', 'frontier-dialog-body');

    // Live 3D Fire Station Status Banner (Pan / Rotating Stick / Tin Coffee Cup)
    const st = campfireSystem.getStationState(fire);
    const hasPan = survivalState.hasItem('cast_iron_pan');
    const hasCup = survivalState.hasItem('tin_cup');
    const statusBanner = el('div', 'frontier-assayer-banner');
    const sLeft = el('div');
    const statusLines = [];
    if (st?.panItems?.length > 0) {
      const pTxt = st.panItems.map((it) => `${getItemDef(it.cookedId)?.shortName || 'Meat'} ${it.ready ? '✓ READY' : `${Math.ceil(it.remainingSec)}s`}`).join(', ');
      statusLines.push(`🍳 Skillet (${st.panItems.length}/3): ${pTxt}`);
    }
    if (st?.stickItem) {
      const it = st.stickItem;
      statusLines.push(`🪵 Rotating Stick (1/1): ${getItemDef(it.cookedId)?.shortName || 'Meat'} ${it.ready ? '✓ READY' : `${Math.ceil(it.remainingSec)}s`}`);
    }
    if (st?.cupJob) {
      statusLines.push(`☕ Tin Cup: Hot Coffee ${st.cupJob.ready ? '✓ READY' : `boiling (${Math.ceil(st.cupJob.remainingSec)}s)`}`);
    }
    sLeft.append(
      el('div', 'frontier-assayer-title', statusLines.length > 0 ? 'Currently On The Fire (Live 3D)' : 'Campfire Coals Ready'),
      el('div', 'frontier-assayer-sub', statusLines.length > 0
        ? statusLines.join(' · ')
        : `Gear: ${hasPan ? '✓ Iron Skillet (3 slots, 8s)' : 'No Skillet (Stick works: 1 slot, 15s)'} · ${hasCup ? '✓ Tin Coffee Cup (9s)' : 'No Tin Cup ($2.50 at Store)'}`)
    );
    const sRight = el('div', 'frontier-dialog-actions');
    if (st && st.readyCount > 0) {
      const grabBtn = el('button', 'frontier-buy-btn primary', `Collect Ready (${st.readyCount})`);
      grabBtn.type = 'button';
      grabBtn.addEventListener('click', () => {
        const res = campfireSystem.collectReadyItems(fire, survivalState);
        if (res.ok) {
          audio?.foley?.playConsumeSound?.('campfire');
          const names = res.collected.map((id) => getItemDef(id)?.shortName || id).join(', ');
          showToast(`Collected ${names} from the fire!`, 'good');
          refreshHotbar();
          renderCampfire();
        }
      });
      sRight.appendChild(grabBtn);
    }
    if (st && st.cookingCount > 0) {
      const tendBtn = el('button', 'frontier-buy-btn', 'Kneel & Watch Fire');
      tendBtn.type = 'button';
      tendBtn.addEventListener('click', () => {
        const anim = st.stickItem && !st.stickItem.ready ? 'roast_stick' : 'campfire_tend';
        closeCampfire({ relock: true });
        controller.startAction(anim, {
          duration: 2.6,
          label: anim === 'roast_stick' ? 'Turning Roasting Stick Over Fire' : 'Tending Campfire Coals',
          upperBodyOnly: false,
          lockMovement: true,
          cancellable: true,
          gazeFollow: 0.85
        });
      });
      sRight.appendChild(tendBtn);
    }
    statusBanner.append(sLeft, sRight);
    body.appendChild(statusBanner);

    const cookGrid = el('div', 'frontier-item-grid');

    const triggerCook = (method, rawId) => {
      const res = method === 'pan'
        ? campfireSystem.startPanCook(fire, rawId, survivalState)
        : campfireSystem.startStickRoast(fire, rawId, survivalState);
      if (!res.ok) {
        showToast(res.reason, 'danger');
        return;
      }
      audio?.foley?.playConsumeSound?.('campfire');
      const label = getItemDef(rawId)?.shortName || 'meat';
      showToast(
        method === 'pan'
          ? `Set ${label} sizzling in your Cast-Iron Skillet (~8s)! Press Esc to watch it cook.`
          : `Skewered ${label} onto the rotating roasting stick (~15s)! Press Esc to watch it turn.`,
        'warm'
      );
      refreshHotbar();
      renderCampfire();
    };

    const addMeatCard = ({ rawId, title, desc }) => {
      const count = survivalState.getItemCount(rawId);
      const card = el('div', 'frontier-item-card');
      card.append(
        el('div', 'frontier-item-name', title),
        el('div', 'frontier-item-desc', `${desc} (Carried: ${count})`)
      );
      const foot = el('div', 'frontier-item-foot');
      foot.style.flexWrap = 'wrap';
      foot.style.gap = '6px';

      const panFull = (st?.panItems?.length || 0) >= 3;
      const panBtn = el('button', `frontier-buy-btn${hasPan && count > 0 && !panFull ? ' primary' : ''}`, hasPan ? (panFull ? 'Skillet Full (3/3)' : '🍳 Skillet (8s)') : 'Need Skillet ($7)');
      panBtn.type = 'button';
      panBtn.disabled = !hasPan || count <= 0 || panFull;
      panBtn.addEventListener('click', () => triggerCook('pan', rawId));

      const stickBusy = Boolean(st?.stickItem);
      const stickBtn = el('button', 'frontier-buy-btn', stickBusy ? 'Stick Busy (1/1)' : '🪵 Roasting Stick (15s)');
      stickBtn.type = 'button';
      stickBtn.disabled = count <= 0 || stickBusy;
      stickBtn.addEventListener('click', () => triggerCook('stick', rawId));

      foot.append(panBtn, stickBtn);
      card.appendChild(foot);
      cookGrid.appendChild(card);
    };

    addMeatCard({
      rawId: 'raw_steak',
      title: '🥩 Plains Steak (Buffalo / Cattle)',
      desc: 'Seared Steak: +68 Hunger, +22 Health, +18 Warmth.'
    });
    addMeatCard({
      rawId: 'salted_pork',
      title: '🍖 Salted Pork',
      desc: 'Fried Pork: +58 Hunger, +14 Health, +15 Warmth.'
    });
    addMeatCard({
      rawId: 'raw_small_game',
      title: '🐇 Small Game (Rabbit / Duck)',
      desc: 'Roasted Game: +34 Hunger, +10 Health, +12 Warmth.'
    });

    // Boil Campfire Coffee in Tin Cup (~9s real time!)
    const coffeeBeans = survivalState.getItemCount('coffee_tin');
    const cupBusy = Boolean(st?.cupJob);
    const coffeeCard = el('div', 'frontier-item-card');
    coffeeCard.append(
      el('div', 'frontier-item-name', '☕ Boil Hot Tin Coffee (9s)'),
      el('div', 'frontier-item-desc', `Set Enamel Tin Cup on the fire stones to boil Grounds into Hot Tin Coffee (+34 Thirst, +32 Warmth, +30 Stamina). Grounds: ${coffeeBeans}`)
    );
    const coffeeFoot = el('div', 'frontier-item-foot');
    coffeeFoot.appendChild(el('span', 'frontier-item-owned', hasCup ? '✓ Tin Cup Owned' : 'Need Tin Cup ($2.50)'));
    const coffeeBtn = el('button', `frontier-buy-btn${hasCup && coffeeBeans > 0 && !cupBusy ? ' primary' : ''}`, cupBusy ? 'Cup on Fire' : (hasCup ? '☕ Set Cup to Boil (9s)' : 'Buy Tin Cup ($2.50)'));
    coffeeBtn.type = 'button';
    coffeeBtn.disabled = !hasCup || coffeeBeans <= 0 || cupBusy;
    coffeeBtn.addEventListener('click', () => {
      const res = campfireSystem.startCoffeeBoil(fire, survivalState);
      if (res.ok) {
        audio?.foley?.playConsumeSound?.('campfire');
        showToast('Set your Tin Coffee Cup on the fire stones to boil (~9s)!', 'warm');
        refreshHotbar();
        renderCampfire();
      } else {
        showToast(res.reason, 'danger');
      }
    });
    coffeeFoot.appendChild(coffeeBtn);
    coffeeCard.appendChild(coffeeFoot);
    cookGrid.appendChild(coffeeCard);

    // Rest 2 Hours
    const rest2Card = el('div', 'frontier-item-card');
    rest2Card.append(
      el('div', 'frontier-item-name', '🌙 Rest by the Fire (2 hrs)'),
      el('div', 'frontier-item-desc', 'Warms your body, restores full Stamina, and heals +20 Health (if fed & not bleeding).')
    );
    const rest2Foot = el('div', 'frontier-item-foot');
    rest2Foot.appendChild(el('span', 'frontier-item-owned', survivalState.bleeding > 0 ? 'Stop bleeding first to heal' : 'Safe warmth'));
    const rest2Btn = el('button', 'frontier-buy-btn primary', 'Rest 2 Hours');
    rest2Btn.type = 'button';
    rest2Btn.addEventListener('click', () => {
      const restLines = [
        'You warm your boots beside the crackling coals as two quiet hours pass.',
        'Woodsmoke drifts across the sky; your breathing steadies and strength returns.',
        'The embers pop softly in the wind — rested and warmed for the trail ahead.'
      ];
      survivalState.restAtCampfire({ hours: 2.0, lighting, npcSim });
      audio?.foley?.playConsumeSound?.('campfire');
      showToast(restLines[Math.floor(Math.random() * restLines.length)], 'warm');
      renderCampfire();
    });
    rest2Foot.appendChild(rest2Btn);
    rest2Card.appendChild(rest2Foot);
    cookGrid.appendChild(rest2Card);

    // Rest Until Dawn (06:15)
    const hoursToDawn = ((6.25 - lighting.timeHours) + 24) % 24 || 6.0;
    const clampedDawn = Math.min(10, Math.max(1.5, hoursToDawn));
    const dawnCard = el('div', 'frontier-item-card');
    dawnCard.append(
      el('div', 'frontier-item-name', `🌅 Sleep Until Morning (${clampedDawn.toFixed(1)} hrs)`),
      el('div', 'frontier-item-desc', 'Pass the cold night beside the embers and wake at first light with restored strength.')
    );
    const dawnFoot = el('div', 'frontier-item-foot');
    dawnFoot.appendChild(el('span', 'frontier-item-owned', 'Advances world clock & NPC routes'));
    const dawnBtn = el('button', 'frontier-buy-btn primary', 'Sleep Until Dawn');
    dawnBtn.type = 'button';
    dawnBtn.addEventListener('click', () => {
      const dawnLines = [
        'You wake to cold ash and a pale eastern sky stretching across the frontier.',
        'First light breaks over the horizon as the last embers fade into gray ash.',
        'Morning dew chills the air, but your bones are rested and ready to ride.'
      ];
      survivalState.restAtCampfire({ hours: clampedDawn, lighting, npcSim });
      audio?.foley?.playConsumeSound?.('campfire');
      showToast(dawnLines[Math.floor(Math.random() * dawnLines.length)], 'warm');
      closeCampfire();
    });
    dawnFoot.appendChild(dawnBtn);
    dawnCard.appendChild(dawnFoot);
    cookGrid.appendChild(dawnCard);

    // Campfire First Aid Remedies (Steep 2x Yarrow Poultice / Mix Warming Salve)
    const campHerbs = survivalState.getItemCount('wild_herbs');
    const campTallow = survivalState.getItemCount('salted_pork') + survivalState.getItemCount('raw_steak');
    const remCard = el('div', 'frontier-item-card');
    remCard.append(
      el('div', 'frontier-item-name', '🌿 Steep Campfire Remedies'),
      el('div', 'frontier-item-desc', 'Brewing Yarrow over a fire yields 2× Poultices (stops bleeding), or render tallow + herbs into Frostbite Warming Salve.')
    );
    const remFoot = el('div', 'frontier-item-foot');
    remFoot.style.flexWrap = 'wrap';
    remFoot.style.gap = '6px';
    const bPoult = el('button', 'frontier-buy-btn', campHerbs >= 2 ? 'Steep 2× Poultice (2 Herbs)' : `Need 2 Herbs (${campHerbs})`);
    bPoult.type = 'button';
    bPoult.disabled = campHerbs < 2;
    bPoult.addEventListener('click', () => {
      const res = survivalState.craftFirstAid('herbal_poultice', { nearCampfire: true });
      if (res.ok) {
        audio?.foley?.playConsumeSound?.('campfire');
        showToast(res.msg, 'good');
        refreshHotbar();
        renderCampfire();
      }
    });
    const bSalve = el('button', 'frontier-buy-btn', (campHerbs >= 1 && campTallow >= 1) ? 'Render Warming Salve' : 'Need Herb + Raw Meat');
    bSalve.type = 'button';
    bSalve.disabled = campHerbs < 1 || campTallow < 1;
    bSalve.addEventListener('click', () => {
      const res = survivalState.craftFirstAid('warming_salve', { nearCampfire: true });
      if (res.ok) {
        audio?.foley?.playConsumeSound?.('campfire');
        showToast(res.msg, 'warm');
        refreshHotbar();
        renderCampfire();
      }
    });
    remFoot.append(bPoult, bSalve);
    remCard.appendChild(remFoot);
    cookGrid.appendChild(remCard);

    // Rough Camp Shave / Hack Trim (requires Frontier Bowie Knife!)
    const hasKnife = survivalState.hasItem('hunting_knife', 1);
    const shaveCard = el('div', 'frontier-item-card');
    shaveCard.append(
      el('div', 'frontier-item-name', '🔪 Rough Field Shave (Bowie Knife)'),
      el(
        'div',
        'frontier-item-desc',
        hasKnife
          ? 'Use firelight & your Bowie knife for a coarse camp shave or hacked haircut to throw off witnesses. Visit a town Barber for proper styles.'
          : 'Requires a Frontier Bowie Knife ($6 at any General Store). For styled cuts & clean shaves, visit a town Barber Shop.'
      )
    );
    const shaveFoot = el('div', 'frontier-item-foot');
    shaveFoot.style.flexWrap = 'wrap';
    shaveFoot.style.gap = '6px';
    if (hasKnife) {
      const sb1 = el('button', 'frontier-buy-btn', 'Stubble');
      sb1.type = 'button';
      sb1.addEventListener('click', () => applyRoughKnifeTrim('stubble', { byCampfire: true }));
      const sb2 = el('button', 'frontier-buy-btn', 'Rough Shave (-1 HP)');
      sb2.type = 'button';
      sb2.addEventListener('click', () => applyRoughKnifeTrim('clean', { byCampfire: true }));
      const sb3 = el('button', 'frontier-buy-btn', 'Hack Hair');
      sb3.type = 'button';
      sb3.addEventListener('click', () => applyRoughKnifeTrim('hair_shag', { byCampfire: true }));
      shaveFoot.append(sb1, sb2, sb3);
    } else {
      shaveFoot.appendChild(el('span', 'frontier-item-owned', 'Need Frontier Bowie Knife ($6)'));
    }
    shaveCard.appendChild(shaveFoot);
    cookGrid.appendChild(shaveCard);

    body.appendChild(cookGrid);
    const foot = el('div', 'frontier-dialog-foot', 'Standing near any campfire also passively warms you against freezing mountain nights.');
    dlg.append(head, body, foot);
    campfireModal.appendChild(dlg);
  }

  function openCampfire(fireRef = null) {
    if (campfireOpen || survivalState.isDead || controller.isInPortraitMode()) return;
    closeSatchel({ relock: false });
    activeCampfireRef = fireRef || campfireSystem.getNearestCampfire(controller.position, 4.2);
    campfireOpen = true;
    if (document.pointerLockElement) document.exitPointerLock?.();
    controller.keys?.clear();
    campfireModal.classList.add('visible');
    campfireModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-active');
    renderCampfire();
  }

  function closeCampfire({ relock = true } = {}) {
    if (!campfireOpen) return;
    campfireOpen = false;
    campfireModal.classList.remove('visible');
    campfireModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-active');
    if (relock && !controller.isInPortraitMode() && !survivalState.isDead) {
      controller.requestPointerLock();
    }
  }

  if (campfireModal) {
    campfireModal.addEventListener('click', (e) => {
      if (e.target === campfireModal) closeCampfire();
    });
  }

  // =========================================================================
  // 5. Interactive Gold Panning Minigame (Swirl & Sift Bar)
  // =========================================================================

  let panTitleEl = null;
  let panSubEl = null;
  let panMarkerEl = null;
  let panZoneEl = null;
  let panDotsEl = null;

  if (panningPanel) {
    panningPanel.innerHTML = '';
    panTitleEl = el('div', 'pan-title', 'Panning for Gold');
    panSubEl = el('div', 'pan-sub', 'Press [Space] or [Click] when the pan hits the Gold Rim!');
    const track = el('div', 'pan-track');
    panZoneEl = el('div', 'pan-zone');
    panMarkerEl = el('div', 'pan-marker');
    track.append(panZoneEl, panMarkerEl);
    panDotsEl = el('div', 'pan-dots');
    const actions = el('div', 'pan-actions');
    const siftBtn = el('button', 'frontier-buy-btn primary', 'Swirl & Sift (Space)');
    siftBtn.type = 'button';
    siftBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlePanSift();
    });
    const cancelBtn = el('button', 'topo-btn', 'Stop (Esc)');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cancelPanning();
    });
    actions.append(siftBtn, cancelBtn);
    panningPanel.append(panTitleEl, panSubEl, track, panDotsEl, actions);
  }

  function startPanning(spot) {
    if (!spot || panState || survivalState.isDead) return;
    if (!survivalState.hasItem('gold_pan')) {
      showToast('You need an Iron Gold Pan ($8 at any General Store counter) to pan here!', 'info');
      return;
    }
    const zoneWidth = 0.24;
    const zoneStart = 0.38;
    panState = {
      spot,
      pos: 0.08,
      dir: 1,
      speed: 1.08 + Math.min(0.45, spot.richness * 0.12),
      zoneStart,
      zoneWidth,
      siftIndex: 0,
      totalSifts: 3,
      hits: 0,
      results: []
    };
    if (panTitleEl) panTitleEl.textContent = `🪙 Panning — ${spot.name} (${spot.tierLabel})`;
    if (panSubEl) {
      const shovelNote = survivalState.hasItem('sluice_shovel') ? ' · Trench Shovel Active (+65%)' : '';
      panSubEl.textContent = `Press [Space] when the marker hits the Gold Rim (3 swirls)${shovelNote}`;
    }
    if (panZoneEl) {
      panZoneEl.style.left = `${zoneStart * 100}%`;
      panZoneEl.style.width = `${zoneWidth * 100}%`;
    }
    renderPanDots();
    panningPanel?.classList.add('visible');
    audio?.foley?.playGoldPanSplash?.(0);
  }

  function renderPanDots() {
    if (!panDotsEl || !panState) return;
    panDotsEl.innerHTML = '';
    for (let i = 0; i < panState.totalSifts; i++) {
      const res = panState.results[i];
      const cls = res === 'hit' ? 'pan-dot hit' : res === 'miss' ? 'pan-dot miss' : 'pan-dot';
      panDotsEl.appendChild(el('span', cls, res === 'hit' ? '★' : res === 'miss' ? '·' : String(i + 1)));
    }
  }

  function handlePanSift() {
    if (!panState) return;
    const inZone = panState.pos >= panState.zoneStart && panState.pos <= panState.zoneStart + panState.zoneWidth;
    if (inZone) {
      panState.hits++;
      panState.results.push('hit');
      audio?.foley?.playGoldPanSplash?.(2);
    } else {
      panState.results.push('miss');
      audio?.foley?.playGoldPanSplash?.(1);
    }
    panState.siftIndex++;
    // Shift gold zone slightly for next swirl
    panState.zoneStart = 0.2 + Math.random() * (0.6 - panState.zoneWidth);
    panState.speed += 0.22;
    if (panZoneEl) {
      panZoneEl.style.left = `${panState.zoneStart * 100}%`;
    }
    renderPanDots();

    if (panState.siftIndex >= panState.totalSifts) {
      const finished = panState;
      panState = null;
      controller.setContinuousAction?.(null);
      panningPanel?.classList.remove('visible');

      const loot = goldPanning.resolvePanningYield(finished.spot, finished.hits);
      if (loot.found.length > 0) {
        const desc = loot.found
          .map((f) => `${f.qty}× ${getItemDef(f.itemId)?.name || f.itemId}`)
          .join(', ');
        audio?.foley?.playCoinClink?.();
        showToast(`Panned ${desc} (Est. ${formatMoney(loot.estValue)} at Assayer)!`, 'good');
      } else {
        showToast('Only river silt & black sand this pan — try another scoop!', 'info');
      }
      refreshHotbar();
    }
  }

  function cancelPanning() {
    if (!panState) return;
    panState = null;
    controller.setContinuousAction?.(null);
    panningPanel?.classList.remove('visible');
  }

  // =========================================================================
  // 6. Permadeath Epitaph Screen (No Mercy — Permanent Game Over)
  // =========================================================================

  function showPermadeathScreen(summary) {
    closeSatchel({ relock: false });
    closeCampfire({ relock: false });
    cancelPanning();
    if (document.pointerLockElement) document.exitPointerLock?.();
    controller.keys?.clear();
    document.body.classList.add('permadeath-active');

    if (!deathOverlay) return;
    const t = sanitizeCharacterTraits(characterRig.traits);
    const witnessDesc = describeCharacterAppearance(t);

    deathOverlay.innerHTML = '';
    const card = el('div', 'permadeath-card');
    card.append(
      el('div', 'pd-eyebrow', 'PERMADEATH — NO MERCY'),
      el('h1', 'pd-title', `${t.name} Has Perished`),
      el('div', 'pd-cause', summary.causeOfDeath),
      el('div', 'pd-desc', `Last known as: ${witnessDesc}`)
    );

    const stats = el('div', 'pd-stats-grid');
    const rows = [
      ['Days Survived', `${summary.daysSurvived.toFixed(1)} days`],
      ['Frontier Traveled', `${summary.distanceKm.toFixed(2)} km`],
      ['Gold Sold', formatMoney(summary.goldEarnedTotal)],
      ['Contracts Completed', String(summary.contractsCompleted || 0)],
      ['Settlements Visited', String(summary.settlementsVisited.length)],
      ['Places Discovered', String(summary.discoveredLocations?.length || summary.settlementsVisited.length)],
      ['Campfires Lit', String(summary.campfiresLit)],
      ['Cash Remaining', formatMoney(summary.cashRemaining || 0)]
    ];
    if ((summary.headDeliveredTotal || 0) > 0) {
      rows.push(['Cattle Delivered', `${summary.headDeliveredTotal} head`]);
    }
    if ((summary.wildHorsesTamed || 0) > 0) {
      rows.push(['Wild Horses Tamed', String(summary.wildHorsesTamed)]);
    }
    for (const [k, v] of rows) {
      const cell = el('div', 'pd-stat-cell');
      cell.append(el('div', 'pd-stat-val', v), el('div', 'pd-stat-lbl', k));
      stats.appendChild(cell);
    }
    card.appendChild(stats);

    const restartBtn = el('button', 'cc-done-btn', 'Begin a New Frontier Life');
    restartBtn.type = 'button';
    restartBtn.addEventListener('click', () => window.location.reload());
    card.appendChild(restartBtn);

    deathOverlay.appendChild(card);
    deathOverlay.classList.add('visible');
    deathOverlay.setAttribute('aria-hidden', 'false');
  }

  survivalState.onDeath = showPermadeathScreen;

  // =========================================================================
  // 7. Global Keyboard Wiring (I for Satchel, Space/Esc for Panning, 1-5 Hotbar)
  // =========================================================================

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (survivalState.isDead) return;

    if (panState) {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handlePanSift();
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault();
        cancelPanning();
        return;
      }
    }

    if (e.code === 'Escape') {
      if (satchelOpen) {
        e.preventDefault();
        closeSatchel();
        return;
      }
      if (campfireOpen) {
        e.preventDefault();
        closeCampfire();
        return;
      }
    }

    if (controller.isInPortraitMode() || controller.isTransitioning()) return;

    if (e.code === 'KeyI' && !e.repeat) {
      if (campfireOpen) closeCampfire({ relock: false });
      if (satchelOpen) closeSatchel();
      else openSatchel();
      return;
    }

    // Quick-Use Hotbar [4]-[8] when NOT in Dev Mode, NOT in NPC dialogue, and no modal is open
    if (
      !controller.devMode &&
      !satchelOpen &&
      !campfireOpen &&
      !panState &&
      !document.body.classList.contains('modal-active') &&
      !document.body.classList.contains('npc-dialogue-active')
    ) {
      if (e.code === 'Digit4' && !e.repeat) triggerHotbarSlot(0);
      else if (e.code === 'Digit5' && !e.repeat) triggerHotbarSlot(1);
      else if (e.code === 'Digit6' && !e.repeat) triggerHotbarSlot(2);
      else if (e.code === 'Digit7' && !e.repeat) triggerHotbarSlot(3);
      else if (e.code === 'Digit8' && !e.repeat) triggerHotbarSlot(4);
    }
  });

  // =========================================================================
  // 8. Per-Frame HUD & Minigame Update
  // =========================================================================

  let _hudAccum = 0;
  refreshHotbar();

  function update(dt) {
    // Update panning minigame needle
    if (panState) {
      panState.pos += panState.dir * panState.speed * dt;
      if (panState.pos >= 0.98) {
        panState.pos = 0.98;
        panState.dir = -1;
      } else if (panState.pos <= 0.02) {
        panState.pos = 0.02;
        panState.dir = 1;
      }
      if (panMarkerEl) {
        panMarkerEl.style.left = `${panState.pos * 100}%`;
      }
      // Keep character crouching & swirling iron pan in rhythm with the needle (with 1st-person eye-tracking!)
      controller.setContinuousAction?.({
        id: 'gold_pan',
        panPhase: panState.pos * Math.PI * 2,
        gazeFollow: 0.72
      });
    }

    // Wound / low-health crimson edge vignette
    if (vignetteEl) {
      const lowHp = survivalState.health < 35 ? (35 - survivalState.health) / 35 : 0;
      const bleedPulse = survivalState.bleeding > 0 ? 0.25 + 0.15 * Math.sin(performance.now() * 0.008) : 0;
      const alpha = Math.min(0.82, Math.max(survivalState.damageFlash * 0.65, lowHp * 0.55 + bleedPulse));
      vignetteEl.style.opacity = alpha.toFixed(3);
    }

    // Subtle Cold Frost / Frostbite / Scorching Heat / Dehydration atmospheric screen-edge cue
    if (climateVignetteEl) {
      const maxFrost = survivalState.getMaxFrostbite ? survivalState.getMaxFrostbite() : 0;
      const coldFrac = Math.max(
        survivalState.bodyTemp < 28 ? Math.min(1, (28 - survivalState.bodyTemp) / 22) : 0,
        maxFrost > 15 ? Math.min(1, (maxFrost - 15) / 65) : 0
      );
      const heatFrac = Math.max(
        survivalState.bodyTemp > 78 ? Math.min(1, (survivalState.bodyTemp - 78) / 18) : 0,
        (survivalState.heatExhaustion || 0) > 25 ? Math.min(1, (survivalState.heatExhaustion - 25) / 65) : 0
      );
      const thirstFrac = survivalState.thirst < 22 ? Math.min(1, (22 - survivalState.thirst) / 22) : 0;
      const warmStress = Math.max(heatFrac, thirstFrac * 0.75);
      if (coldFrac > 0.02) {
        climateVignetteEl.style.background = 'radial-gradient(circle at center, rgba(145, 205, 255, 0) 56%, rgba(130, 198, 255, 0.44) 100%)';
        climateVignetteEl.style.opacity = (coldFrac * 0.82).toFixed(3);
      } else if (warmStress > 0.02) {
        climateVignetteEl.style.background = 'radial-gradient(circle at center, rgba(255, 166, 77, 0) 58%, rgba(235, 128, 42, 0.38) 100%)';
        climateVignetteEl.style.opacity = (warmStress * 0.74).toFixed(3);
      } else {
        climateVignetteEl.style.opacity = '0';
      }
    }

    // Live-refresh campfire cooking countdowns while Campfire Modal is open!
    if (campfireOpen) {
      campfireRefreshAccum += dt;
      if (campfireRefreshAccum >= 0.4) {
        campfireRefreshAccum = 0;
        const st = campfireSystem.getStationState(activeCampfireRef);
        if (st && (st.cookingCount > 0 || st.readyCount > 0)) {
          renderCampfire();
        }
      }
    }

    // Throttle DOM text updates to ~10 Hz
    _hudAccum += dt;
    if (_hudAccum < 0.1) return;
    _hudAccum = 0;

    if (hudVitals) {
      if (barHp) barHp.style.width = `${Math.max(0, Math.min(100, survivalState.health)).toFixed(1)}%`;
      if (barHunger) barHunger.style.width = `${Math.max(0, Math.min(100, survivalState.hunger)).toFixed(1)}%`;
      if (barThirst) barThirst.style.width = `${Math.max(0, Math.min(100, survivalState.thirst)).toFixed(1)}%`;
      if (barStamina) barStamina.style.width = `${Math.max(0, Math.min(100, survivalState.stamina)).toFixed(1)}%`;
      if (valHp) valHp.textContent = String(Math.round(survivalState.health));
      if (valCash) valCash.textContent = formatMoney(survivalState.cash);

      if (badgeTemp) {
        const ti = survivalState.getTemperatureStatus();
        badgeTemp.textContent = ti.label;
        badgeTemp.style.color = ti.color;
        badgeTemp.classList.toggle('danger', ti.dangerous);
      }
      if (badgeBleed) {
        badgeBleed.style.display = survivalState.bleeding > 0 ? 'inline-flex' : 'none';
      }
      if (badgeFire) {
        badgeFire.style.display = survivalState.nearCampfire ? 'inline-flex' : 'none';
      }
      if (badgeWet) {
        const wz = survivalState.wetnessZones || { feet: survivalState.wetness, legs: survivalState.wetness, torso: survivalState.wetness };
        const maxZone = Math.max(wz.feet, wz.legs, wz.torso);
        const showWet = maxZone >= 20;
        badgeWet.style.display = showWet ? 'inline-flex' : 'none';
        if (showWet) {
          badgeWet.textContent = wz.torso >= 28 ? '💧 Soaked' : (wz.legs >= 24 ? '💧 Wet Legs' : '💧 Wet Boots');
        }
      }
      if (badgeFrost) {
        const maxF = survivalState.getMaxFrostbite ? survivalState.getMaxFrostbite() : 0;
        const showFrost = maxF >= 18;
        badgeFrost.style.display = showFrost ? 'inline-flex' : 'none';
        if (showFrost) {
          const fb = survivalState.frostbite;
          const worst = ['hands', 'feet', 'head', 'torso'].reduce((a, b) => (fb[b] > fb[a] ? b : a), 'hands');
          badgeFrost.textContent = `❄️ Frost (${worst[0].toUpperCase() + worst.slice(1)})`;
        }
      }
      if (badgeHeat) {
        const showHeat = survivalState.heatExhaustion >= 32;
        badgeHeat.style.display = showHeat ? 'inline-flex' : 'none';
        if (showHeat) badgeHeat.textContent = survivalState.heatExhaustion >= 70 ? '☀️ Sunstroke' : '☀️ Overheating';
      }
      if (badgeInjury) {
        const parts = [];
        if (survivalState.legFracture > 0) parts.push(survivalState.legSplinted ? 'Splinted' : 'Fractured');
        if (survivalState.armInjury > 0) parts.push('Arm Wound');
        if (survivalState.bulletLodged) parts.push('Lead');
        badgeInjury.style.display = parts.length > 0 ? 'inline-flex' : 'none';
        if (parts.length > 0) badgeInjury.textContent = `🦴 ${parts.join(' · ')}`;
      }
    }

    refreshHotbar();
  }

  return {
    openSatchel,
    closeSatchel,
    openCampfire,
    closeCampfire,
    startPanning,
    cancelPanning,
    showToast,
    isAnyModalOpen: () => satchelOpen || campfireOpen || Boolean(panState),
    isPanning: () => Boolean(panState),
    update
  };
}
