// Lightweight Frontier Contract & Caravan Employment System
// Supports:
// - Caravan roles: 'guard' (rations + loaner firearm/ammo + highest pay),
//   'driver' (rations + drive the caravan wagon + good pay),
//   'passenger' (basic rations + tag along in wagon bed or on horseback)
// - Town Courier Dispatches: quick beginner delivery jobs between nearby settlements
// - Loaner gear tracking & Witness/Rumor consequences if a player deserts with a loaned firearm.

import { buildPlayerVisibleSnapshot } from '../npc/npcMemory.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export const CARAVAN_ROLE = Object.freeze({
  GUARD: 'guard',
  DRIVER: 'driver',
  PASSENGER: 'passenger'
});

export const CARAVAN_ROLE_LABEL = Object.freeze({
  [CARAVAN_ROLE.GUARD]: 'Caravan Guard',
  [CARAVAN_ROLE.DRIVER]: 'Wagon Driver',
  [CARAVAN_ROLE.PASSENGER]: 'Caravan Passenger'
});

export class ContractSystem {
  constructor({ npcSim, survivalState, characterRig = null, npcMemory = null, stableSystem = null } = {}) {
    this.npcSim = npcSim;
    this.survivalState = survivalState;
    this.characterRig = characterRig;
    this.npcMemory = npcMemory;
    this.stableSystem = stableSystem;

    this.activeContract = null;
    this.completedCount = 0;
    this.history = [];
    this._nextContractId = 1;
    this._strayTimer = 0;
    this._listeners = new Set();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn(this.activeContract);
      } catch (err) {
        console.error('ContractSystem listener error:', err);
      }
    }
  }

  getActiveContract() {
    return this.activeContract;
  }

  getActiveCaravanGroupId() {
    if (this.activeContract && this.activeContract.type === 'caravan' && this.activeContract.status === 'active') {
      return this.activeContract.groupId;
    }
    return -1;
  }

  getActiveCaravanRole() {
    if (this.activeContract && this.activeContract.type === 'caravan' && this.activeContract.status === 'active') {
      return this.activeContract.role;
    }
    return null;
  }

  computeCaravanPay(group, role) {
    const distKm = Math.max(0.8, (group?.route?.totalLen || 1800) / 1000);
    if (role === CARAVAN_ROLE.GUARD) {
      return Math.round(clamp(16 + distKm * 4.5, 22, 48));
    }
    if (role === CARAVAN_ROLE.DRIVER) {
      return Math.round(clamp(12 + distKm * 3.6, 16, 36));
    }
    return 0; // Tagging along / riding passenger gets free rations & protection
  }

  /**
   * Signs the player onto a staging or traveling caravan in one of 3 roles:
   * 'guard' | 'driver' | 'passenger'.
   */
  joinCaravan(group, role = CARAVAN_ROLE.GUARD, { giverNpcId = -1, giverName = 'Caravan Master' } = {}) {
    if (!group || !this.survivalState) {
      return { ok: false, reason: 'No caravan available.' };
    }
    if (this.activeContract && this.activeContract.status === 'active') {
      return { ok: false, reason: `You already have an active contract (${this.activeContract.title}).` };
    }

    const destLoc = this.npcSim?.routes?.byId?.get(group.toId);
    const originLoc = this.npcSim?.routes?.byId?.get(group.fromId);
    const rewardCash = this.computeCaravanPay(group, role);

    // Grant trail rations ONLY if the player actually has pack/pocket space to carry them!
    let rationsGiven = 0;
    let rationsSkipped = 0;
    const tryGiveRation = (id, qty) => {
      for (let i = 0; i < qty; i++) {
        if (this.survivalState.canCarryInPlayerPack(id, 1) || this.survivalState.canCarryInHorsePack(id, 1)) {
          if (this.survivalState.addItem(id, 1, { allowHorseOverflow: true })) {
            rationsGiven++;
            continue;
          }
        }
        rationsSkipped++;
      }
    };

    tryGiveRation('hardtack', 2);
    if (role === CARAVAN_ROLE.GUARD || role === CARAVAN_ROLE.DRIVER) {
      tryGiveRation('jerky', 1);
    }

    // For Guards: provide a loaner firearm & ammunition if they don't already own a longarm!
    let loanedWeaponId = null;
    let ammoGranted = 0;
    if (role === CARAVAN_ROLE.GUARD) {
      const hasCarbine = this.survivalState.ownsWeapon('carbine_rifle');
      const hasShotgun = this.survivalState.ownsWeapon('coach_shotgun');
      if (!hasCarbine && !hasShotgun) {
        const res = this.survivalState.grantLoanerWeapon('carbine_rifle', 'ammo_rifle', 12);
        if (res.grantedWeapon) {
          loanedWeaponId = 'carbine_rifle';
          ammoGranted = 12;
        }
      } else {
        // Already owns a longarm -> issue 8 free guard rounds for their weapon!
        const ammoId = hasCarbine ? 'ammo_rifle' : 'ammo_shotgun';
        this.survivalState.grantLoanerWeapon(null, ammoId, 8);
        ammoGranted = 8;
      }
    }

    const roleLabel = CARAVAN_ROLE_LABEL[role] || 'Caravan Hand';
    const destName = destLoc?.name || group.toId || 'the Frontier';
    const contract = {
      id: this._nextContractId++,
      type: 'caravan',
      role,
      roleLabel,
      title: `${roleLabel} → ${destName}`,
      groupId: group.id,
      giverNpcId,
      giverName,
      originName: originLoc?.name || group.fromId || 'Town',
      destName,
      destX: destLoc?.x ?? group.x,
      destZ: destLoc?.z ?? group.z,
      rewardCash,
      loanedWeaponId,
      ammoGranted,
      status: 'active'
    };

    this.activeContract = contract;
    this._strayTimer = 0;
    group.playerContractRole = role;

    const rationNote = rationsGiven > 0
      ? (rationsSkipped > 0 ? ` Took ${rationsGiven} rations (not enough pack room for the rest).` : ' Issued trail rations.')
      : ' (No room in pockets/pack to carry trail rations.)';
    const gearNote = loanedWeaponId
      ? ` Issued a loaner Carbine Rifle & 12 rounds.${rationNote}`
      : (ammoGranted > 0 ? ` Issued ${ammoGranted} guard rounds.${rationNote}` : rationNote);
    const payNote = rewardCash > 0 ? ` Pay on arrival: $${rewardCash}.` : ' Free passage & protection.';
    this.survivalState.pushToast(`Signed on as ${roleLabel} to ${destName}!${gearNote}${payNote}`, 'good');
    this._emit();
    return { ok: true, contract };
  }

  /**
   * Starts a quick town-to-town courier dispatch for easy beginner cash.
   */
  startCourierContract({ originLoc, destLoc, giverNpcId = -1, giverName = 'Merchant' }) {
    if (!destLoc || !this.survivalState) {
      return { ok: false, reason: 'No destination available.' };
    }
    if (this.activeContract && this.activeContract.status === 'active') {
      return { ok: false, reason: `Finish your current contract (${this.activeContract.title}) first.` };
    }

    const distMeters = Math.hypot(
      (destLoc.x || 0) - (originLoc?.x || 0),
      (destLoc.z || 0) - (originLoc?.z || 0)
    );
    const rewardCash = Math.round(clamp(7 + (distMeters / 1000) * 3.8, 8, 24));

    const contract = {
      id: this._nextContractId++,
      type: 'courier',
      role: 'courier',
      roleLabel: 'Courier Dispatch',
      title: `Dispatch → ${destLoc.name}`,
      groupId: -1,
      giverNpcId,
      giverName,
      originName: originLoc?.name || 'Town',
      destName: destLoc.name,
      destX: destLoc.x,
      destZ: destLoc.z,
      rewardCash,
      loanedWeaponId: null,
      status: 'active'
    };

    this.activeContract = contract;
    this.survivalState.pushToast(
      `Accepted Courier Dispatch to ${destLoc.name} ($${rewardCash} on arrival). Check your Map [M].`,
      'good'
    );
    this._emit();
    return { ok: true, contract };
  }

  /**
   * Starts a Merchant Wagon Freight Haul contract (supports optional rental downpayment advance!).
   */
  startFreightContract({ originLoc, destLoc, giverNpcId = -1, giverName = 'Merchant', downpayment = 0 }) {
    if (!destLoc || !this.survivalState) {
      return { ok: false, reason: 'No freight destination available.' };
    }
    if (this.activeContract && this.activeContract.status === 'active') {
      return { ok: false, reason: `Finish your current contract (${this.activeContract.title}) first.` };
    }

    const distMeters = Math.hypot(
      (destLoc.x || 0) - (originLoc?.x || 0),
      (destLoc.z || 0) - (originLoc?.z || 0)
    );
    const grossPay = Math.round(clamp(22 + (distMeters / 1000) * 6.5, 26, 58));
    const advance = Math.max(0, Math.min(18, Math.round(downpayment || 0)));
    if (advance > 0) {
      this.survivalState.addCash(advance);
    }
    const netReward = Math.max(8, grossPay - advance);

    const contract = {
      id: this._nextContractId++,
      type: 'freight',
      role: 'freight',
      roleLabel: 'Wagon Freight',
      title: `Freight Haul → ${destLoc.name}`,
      groupId: -1,
      giverNpcId,
      giverName,
      originName: originLoc?.name || 'Town',
      destId: destLoc.id,
      destName: destLoc.name,
      destX: destLoc.x,
      destZ: destLoc.z,
      rewardCash: netReward,
      advanceGiven: advance,
      loanedWeaponId: null,
      status: 'active'
    };

    this.activeContract = contract;
    const advNote = advance > 0
      ? ` Merchant advanced $${advance} to rent a wagon at the Livery Stables (net payout $${netReward} on arrival).`
      : ` Haul cargo by wagon to ${destLoc.name} for $${netReward}.`;
    this.survivalState.pushToast(`Accepted Freight Contract to ${destLoc.name}!${advNote}`, 'good');
    this._emit();
    return { ok: true, contract };
  }

  /**
   * Starts a Stable-to-Stable Horse String Delivery contract!
   */
  startHorseDeliveryContract({ originName = 'Stables', destLoc, horseCount = 2, rewardCash = 22 }) {
    if (!destLoc || !this.survivalState) return { ok: false, reason: 'No destination stable.' };
    if (this.activeContract && this.activeContract.status === 'active') {
      return { ok: false, reason: `Finish your current contract (${this.activeContract.title}) first.` };
    }
    const contract = {
      id: this._nextContractId++,
      type: 'horse_delivery',
      role: 'horse_delivery',
      roleLabel: 'Horse String Delivery',
      title: `Deliver ${horseCount} Horses → ${destLoc.name}`,
      groupId: -1,
      giverNpcId: -1,
      giverName: `${originName} Stablemaster`,
      originName,
      destId: destLoc.id,
      destName: destLoc.name,
      destX: destLoc.x,
      destZ: destLoc.z,
      rewardCash,
      loanedWeaponId: null,
      status: 'active'
    };
    this.activeContract = contract;
    this.survivalState.pushToast(
      `Leading ${horseCount} stable horses to ${destLoc.name} ($${rewardCash} on delivery). Check Map [M]!`,
      'good'
    );
    this._emit();
    return { ok: true, contract };
  }

  /**
   * Finds a nearby neighboring settlement for a quick beginner courier job.
   */
  pickCourierDestination(originId) {
    const settlements = this.npcSim?.macroWorld?.settlements || [];
    const origin = settlements.find((s) => s.id === originId) || settlements[0];
    if (!origin) return null;
    const candidates = settlements
      .filter((s) => s.id !== origin.id)
      .map((s) => ({ loc: s, dist: Math.hypot(s.x - origin.x, s.z - origin.z) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3);
    if (!candidates.length) return null;
    return candidates[Math.floor(Math.random() * candidates.length)].loc;
  }

  /**
   * Called every frame to track caravan arrival, courier delivery, or desertion.
   */
  update(dt, playerPos) {
    const c = this.activeContract;
    if (!c || c.status !== 'active' || !playerPos) return;

    if (c.type === 'courier') {
      const distDest = Math.hypot(playerPos.x - c.destX, playerPos.z - c.destZ);
      if (distDest <= 92) {
        this._completeActiveContract(`Delivered dispatch to ${c.destName}! Earned $${c.rewardCash}.`);
      }
      return;
    }

    if (c.type === 'freight') {
      const distDest = Math.hypot(playerPos.x - c.destX, playerPos.z - c.destZ);
      if (distDest <= 105) {
        this._completeActiveContract(`Delivered merchant freight to ${c.destName}! Earned $${c.rewardCash}.`);
      }
      return;
    }

    if (c.type === 'horse_delivery') {
      const distDest = Math.hypot(playerPos.x - c.destX, playerPos.z - c.destZ);
      if (distDest <= 115) {
        const delivered = this.stableSystem?.completeHorseDelivery?.(c.destId) || 0;
        this._completeActiveContract(
          `Delivered ${delivered || 'the'} stable horses safely to ${c.destName} Stables! Earned $${c.rewardCash}.`
        );
      }
      return;
    }

    if (c.type === 'caravan') {
      const group = this.npcSim?.groups?.find((g) => g.id === c.groupId);
      const distDest = Math.hypot(playerPos.x - c.destX, playerPos.z - c.destZ);

      // Group arrived & settled into destination settlement!
      if (!group) {
        if (distDest <= 260) {
          this._completeActiveContract(
            c.rewardCash > 0
              ? `Caravan reached ${c.destName}! Paid $${c.rewardCash}.`
              : `Arrived safely in ${c.destName} with the caravan!`
          );
        } else {
          this._desertActiveContract('The caravan reached its destination without you.');
        }
        return;
      }

      // Check if player strayed too far from a moving caravan
      if (group.mode === 'migrate') {
        const distGroup = Math.hypot(playerPos.x - group.x, playerPos.z - group.z);
        if (distGroup > 340) {
          this._strayTimer += dt;
          if (this._strayTimer >= 18.0) {
            this._desertActiveContract(`You abandoned the caravan bound for ${c.destName}.`);
          }
        } else {
          this._strayTimer = Math.max(0, this._strayTimer - dt * 2.0);
        }
      }
    }
  }

  _completeActiveContract(toastMsg) {
    const c = this.activeContract;
    if (!c) return;
    c.status = 'completed';
    this.completedCount++;
    this.history.unshift({ ...c });
    if (this.history.length > 16) this.history.length = 16;

    if (c.rewardCash > 0) {
      this.survivalState.addCash(c.rewardCash);
    }
    let loanNote = '';
    if (c.loanedWeaponId) {
      const returned = this.survivalState.reclaimLoanerWeapon(c.loanedWeaponId);
      if (returned) loanNote = ' Returned loaner rifle.';
    }
    this.survivalState.pushToast(`${toastMsg}${loanNote}`, 'good');
    this.activeContract = null;
    this._emit();
  }

  _desertActiveContract(reason) {
    const c = this.activeContract;
    if (!c) return;
    c.status = 'deserted';
    this.history.unshift({ ...c });
    if (this.history.length > 16) this.history.length = 16;

    // If the player ran off with a loaned firearm, record a Witness Description & Frontier Rumor!
    if (c.loanedWeaponId) {
      const snap = this.characterRig
        ? buildPlayerVisibleSnapshot({ characterRig: this.characterRig, survivalState: this.survivalState })
        : null;
      if (this.npcMemory?.recordWitnessCrime && snap) {
        this.npcMemory.recordWitnessCrime(c.giverNpcId, {
          settlementId: c.originId || null,
          locationName: c.originName || 'the frontier',
          groupId: c.caravanGroupId ?? -1,
          x: c.destX ?? 0,
          z: c.destZ ?? 0,
          playerVisible: snap,
          crime: 'loaner_theft',
          distance: 6,
          visibility: 1.0,
          nowSec: performance.now() * 0.001,
          simDay: this.npcSim?.simDays || 1.0
        });
      }
      this.npcSim?._logEvent?.(
        'rumor',
        `A hired guard deserted ${c.originName} → ${c.destName} with a loaned rifle!`,
        c.destX,
        c.destZ,
        { originSettlementId: c.originId || null, originGroupId: c.caravanGroupId ?? -1 }
      );
      this.survivalState.pushToast(
        `${reason} Word is spreading in ${c.originName} that you stole their loaned rifle!`,
        'danger'
      );
    } else {
      this.survivalState.pushToast(reason, 'info');
    }

    this.activeContract = null;
    this._emit();
  }
}

export function createContractSystem(opts) {
  return new ContractSystem(opts);
}
