// Combat HUD: Dynamic Crosshair (Cross / Precision Rifle / Shotgun Spread Circle),
// Anatomical Hit-Marker Feedback, Bottom-Right Firearm & Ammo Card, and Outlaw Ambush Alert.

import { WEAPON_IDS, getWeaponSpec } from './weaponCatalog.js';

export function createCombatUI({ combatSystem, controller }) {
  const weaponCard = document.getElementById('hud-weapon-card');
  const wName = document.getElementById('hud-weapon-name');
  const wRole = document.getElementById('hud-weapon-role');
  const wAmmo = document.getElementById('hud-weapon-ammo');
  const wPips = document.getElementById('hud-weapon-pips');
  const wReloadBar = document.getElementById('hud-weapon-reload-fill');
  const wSlotsRow = document.getElementById('hud-weapon-slots');

  const reticle = document.getElementById('combat-reticle');
  const hitMarker = document.getElementById('combat-hitmarker');
  const hitLabel = document.getElementById('combat-hitlabel');
  const alertBanner = document.getElementById('combat-alert');

  let alertTimer = 0;

  // Build physical carry-slot pills ([1] Holster, [2] Back Sling, [3] Horse Scabbard)
  const PHYSICAL_SLOTS = [
    { id: 'holster',  key: '1', fallbackLabel: 'Holster' },
    { id: 'sling',    key: '2', fallbackLabel: 'Back' },
    { id: 'scabbard', key: '3', fallbackLabel: 'Scabbard' }
  ];
  const slotBtns = new Map();
  if (wSlotsRow) {
    wSlotsRow.innerHTML = '';
    for (const slot of PHYSICAL_SLOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wslot-btn';
      btn.innerHTML = `<span class="wslot-key">${slot.key}</span><span class="wslot-lbl">${slot.fallbackLabel}</span>`;
      btn.addEventListener('click', () => combatSystem.equipFromPhysicalSlot(slot.id));
      wSlotsRow.appendChild(btn);
      slotBtns.set(slot.id, { btn, lbl: btn.querySelector('.wslot-lbl'), fallbackLabel: slot.fallbackLabel });
    }
  }

  function showAlert(message, duration = 4.5) {
    if (!alertBanner) return;
    alertBanner.textContent = `⚠ ${message}`;
    alertBanner.classList.add('visible');
    alertTimer = duration;
  }

  let _lastPipsKey = '';

  function update(dt) {
    if (alertTimer > 0) {
      alertTimer -= dt;
      if (alertTimer <= 0 && alertBanner) {
        alertBanner.classList.remove('visible');
      }
    }

    const st = combatSystem.getHudState();
    const hidden = controller.isInPortraitMode() || controller.devMode || document.body.classList.contains('permadeath-active');

    // Update Weapon Card
    if (weaponCard) {
      weaponCard.classList.toggle('hidden', hidden);
      if (!hidden) {
        if (st.spec) {
          const magCap = st.magSize || st.spec.magSize;
          if (wName) wName.textContent = st.isDualWielding ? `${st.spec.icon} Dual Frontier Revolvers` : `${st.spec.icon} ${st.spec.name}`;
          if (wRole) {
            wRole.textContent = st.isDrawing
              ? 'Drawing firearm...'
              : (st.reloading ? 'Reloading...' : `${st.spec.roleLabel} · [RMB] Aim · [C] Holdup · [R] Reload · [X] Stow`);
          }
          if (wAmmo) wAmmo.textContent = `${st.chamber} / ${st.reserve}`;

          const pipsKey = `${st.spec.id}:${st.chamber}:${magCap}`;
          if (wPips && pipsKey !== _lastPipsKey) {
            _lastPipsKey = pipsKey;
            let html = '';
            for (let i = 0; i < magCap; i++) {
              html += `<span class="ammo-pip${i < st.chamber ? ' loaded' : ''}"></span>`;
            }
            wPips.innerHTML = html;
          }
          if (wReloadBar) {
            const barFrac = st.isDrawing ? st.drawFrac : (st.reloading ? st.reloadFrac : 0);
            wReloadBar.style.width = barFrac > 0 ? `${(barFrac * 100).toFixed(1)}%` : '0%';
          }
        } else {
          if (wName) wName.textContent = 'Holstered';
          if (wRole) wRole.textContent = '[1] Holster · [2] Back · [3] Scabbard · [Q] Cycle';
          if (wAmmo) wAmmo.textContent = '—';
          if (wPips && _lastPipsKey !== 'none') {
            _lastPipsKey = 'none';
            wPips.innerHTML = '';
          }
          if (wReloadBar) wReloadBar.style.width = '0%';
        }

        const slotWeaponMap = {
          holster: st.holsterWeapon || (st.equippedId === 'revolver_colt' ? 'revolver_colt' : null),
          sling: st.slingWeapon || (st.equippedId && st.equippedId !== 'revolver_colt' && st.hasSling ? st.equippedId : null),
          scabbard: st.scabbardWeapon || (st.equippedId && st.equippedId !== 'revolver_colt' && !st.hasSling && st.hasScabbard ? st.equippedId : null)
        };
        for (const [slotId, entry] of slotBtns.entries()) {
          const wid = slotWeaponMap[slotId];
          const spec = wid ? getWeaponSpec(wid) : null;
          if (entry.lbl) entry.lbl.textContent = spec ? spec.shortName : entry.fallbackLabel;
          entry.btn.classList.toggle('active', Boolean(wid && st.equippedId === wid));
          entry.btn.classList.toggle('unowned', !wid);
        }
      }
    }

    // Dynamic Reticle (only expands into full combat sights while actively aiming with RMB!)
    const baseCrosshair = document.getElementById('crosshair');
    if (reticle) {
      const showReticle = !hidden && Boolean(st.spec) && st.isAiming && !st.isDrawing && st.adsAlpha > 0.25 && (controller.isLocked || controller.gameplayEngaged);
      reticle.classList.toggle('visible', showReticle);
      if (baseCrosshair) {
        baseCrosshair.style.display = showReticle ? 'none' : '';
      }
      if (showReticle && st.spec) {
        const isCircle = st.spec.crosshairStyle === 'circle';
        reticle.classList.toggle('shotgun-circle', isCircle);
        reticle.classList.toggle('precision-rifle', st.spec.crosshairStyle === 'precision');
        const spreadPx = isCircle
          ? (48 - st.adsAlpha * 14 + st.recoilKick * 22)
          : (st.spec.crosshairStyle === 'precision'
            ? (24 - st.adsAlpha * 16 + st.recoilKick * 18)
            : (28 - st.adsAlpha * 14 + st.recoilKick * 20));
        reticle.style.setProperty('--reticle-gap', `${spreadPx.toFixed(1)}px`);
      }
    }

    // Anatomical Hit-Marker Feedback
    if (hitMarker) {
      hitMarker.classList.toggle('visible', st.hitMarkerActive);
      hitMarker.classList.toggle('fatal', st.hitMarkerFatal);
    }
    if (hitLabel) {
      hitLabel.classList.toggle('visible', st.hitMarkerActive && Boolean(st.hitMarkerLabel));
      hitLabel.classList.toggle('fatal', st.hitMarkerFatal);
      if (st.hitMarkerActive && st.hitMarkerLabel) {
        hitLabel.textContent = st.hitMarkerLabel;
      }
    }
  }

  return {
    showAlert,
    update
  };
}
