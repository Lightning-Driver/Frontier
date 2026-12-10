// Livery & Stable Modal UI (Press [E] at any town's Stable Corral)
// Lets players buy finite horses (showing breed, speed & stamina), buy/rent finite wagons,
// return rented wagons, and take Stable-to-Stable Horse String Delivery contracts!

import { formatMoney } from '../survival/itemCatalog.js';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function createStableShop({ stableSystem, survivalState, contractSystem, wagonManager, controller, audio }) {
  const modal = document.createElement('div');
  modal.id = 'stable-shop-modal';
  modal.className = 'frontier-modal';
  modal.setAttribute('aria-hidden', 'true');
  document.body.appendChild(modal);

  let isOpen = false;
  let activeSettlementId = null;
  let activeTab = 'horses'; // 'horses' | 'wagons' | 'deliveries'

  function close({ relock = true } = {}) {
    if (!isOpen) return;
    isOpen = false;
    modal.classList.remove('visible');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-active');
    if (relock && !controller.isInPortraitMode() && !survivalState.isDead) {
      controller.requestPointerLock();
    }
  }

  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    }
  });

  function render() {
    if (!isOpen || !activeSettlementId) return;
    const st = stableSystem.getStable(activeSettlementId);
    if (!st) return;

    modal.innerHTML = '';
    const dlg = el('div', 'frontier-dialog');

    const head = el('div', 'frontier-dialog-head');
    const titleWrap = el('div');
    titleWrap.append(
      el('div', 'frontier-dialog-title', `🐴 ${st.settlementName} Livery & Stables`),
      el('div', 'frontier-dialog-sub', `Cash: ${formatMoney(survivalState.cash)} · Finite local stock: ${st.horses.length} horses, ${st.wagons.length} wagons`)
    );
    const closeBtn = el('button', 'frontier-close-btn', '✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => close());
    head.append(titleWrap, closeBtn);

    const tabs = el('div', 'frontier-tabs');
    for (const [id, lbl] of [
      ['horses', `Horses (${st.horses.length})`],
      ['wagons', `Wagons (${st.wagons.length})`],
      ['deliveries', 'Horse Deliveries']
    ]) {
      const b = el('button', `frontier-tab-btn${activeTab === id ? ' active' : ''}`, lbl);
      b.type = 'button';
      b.addEventListener('click', () => {
        activeTab = id;
        render();
      });
      tabs.appendChild(b);
    }

    const body = el('div', 'frontier-dialog-body');

    if (activeTab === 'horses') {
      if (st.horses.length === 0) {
        body.appendChild(
          el('div', 'frontier-assayer-sub', 'Corral is currently empty — all local horses have been sold! Check back later once neighboring stables deliver new stock.')
        );
      } else {
        const grid = el('div', 'frontier-item-grid');
        for (const h of st.horses) {
          const card = el('div', 'frontier-item-card');
          const top = el('div', 'frontier-item-top');
          top.append(
            el('div', 'frontier-item-name', `🐎 ${h.traits.name} (${h.breedLabel})`),
            el('div', 'frontier-item-price', formatMoney(h.price))
          );
          const desc = el(
            'div',
            'frontier-item-desc',
            `${h.roleTag} · Speed ${Math.round(h.speedMult * 100)}% · Stamina ${h.maxStamina}`
          );
          const foot = el('div', 'frontier-item-foot');
          const canAfford = survivalState.cash + 0.001 >= h.price;
          const buyBtn = el('button', 'frontier-buy-btn', canAfford ? `Buy ${formatMoney(h.price)}` : 'Insufficient Cash');
          buyBtn.type = 'button';
          buyBtn.disabled = !canAfford;
          buyBtn.addEventListener('click', () => {
            const res = stableSystem.buyHorse(activeSettlementId, h.id, survivalState);
            if (res.ok) {
              audio?.foley?.playCoinSound?.();
              render();
            } else {
              survivalState.pushToast(res.reason, 'danger');
            }
          });
          foot.append(el('span', 'frontier-item-owned', 'In Corral'), buyBtn);
          card.append(top, desc, foot);
          grid.appendChild(card);
        }
        body.appendChild(grid);
      }
    } else if (activeTab === 'wagons') {
      // Check if player has a nearby rented wagon they can return!
      const nearWagon = wagonManager?.findNearestPlayerWagon(controller.position, 28);
      if (nearWagon && nearWagon.isRented) {
        const retBox = el('div', 'frontier-assayer-box');
        retBox.style.marginBottom = '10px';
        retBox.appendChild(el('div', 'frontier-assayer-title', `Return Rented ${nearWagon.spec.name}`));
        const retBtn = el('button', 'frontier-buy-btn', 'Return Wagon');
        retBtn.type = 'button';
        retBtn.addEventListener('click', () => {
          stableSystem.returnRentedWagon(activeSettlementId, nearWagon, survivalState);
          render();
        });
        retBox.appendChild(retBtn);
        body.appendChild(retBox);
      }

      if (st.wagons.length === 0) {
        body.appendChild(
          el('div', 'frontier-assayer-sub', 'No wagons currently left in the yard.')
        );
      } else {
        const grid = el('div', 'frontier-item-grid');
        for (const w of st.wagons) {
          const card = el('div', 'frontier-item-card');
          const top = el('div', 'frontier-item-top');
          top.append(
            el('div', 'frontier-item-name', `🛞 ${w.spec.name}`),
            el('div', 'frontier-item-price', formatMoney(w.buyPrice))
          );
          const desc = el(
            'div',
            'frontier-item-desc',
            `${w.spec.subtitle} · Holds up to ${w.spec.maxPacks} Trail Packs (${w.spec.maxPacks * 8} slots) · Needs ${w.spec.requiredHorses} horse(s).`
          );
          const foot = el('div', 'frontier-item-foot');
          const rentBtn = el('button', 'frontier-buy-btn', `Rent ${formatMoney(w.rentPrice)}`);
          rentBtn.type = 'button';
          rentBtn.disabled = survivalState.cash + 0.001 < w.rentPrice;
          rentBtn.addEventListener('click', () => {
            const res = stableSystem.acquireWagon(activeSettlementId, w.id, 'rent', survivalState);
            if (res.ok) { audio?.foley?.playCoinSound?.(); render(); }
            else survivalState.pushToast(res.reason, 'danger');
          });
          const buyBtn = el('button', 'frontier-buy-btn', `Buy ${formatMoney(w.buyPrice)}`);
          buyBtn.type = 'button';
          buyBtn.disabled = survivalState.cash + 0.001 < w.buyPrice;
          buyBtn.addEventListener('click', () => {
            const res = stableSystem.acquireWagon(activeSettlementId, w.id, 'buy', survivalState);
            if (res.ok) { audio?.foley?.playCoinSound?.(); render(); }
            else survivalState.pushToast(res.reason, 'danger');
          });
          foot.append(rentBtn, buyBtn);
          card.append(top, desc, foot);
          grid.appendChild(card);
        }
        body.appendChild(grid);
      }
    } else if (activeTab === 'deliveries') {
      const activeJob = contractSystem?.getActiveContract?.();
      if (activeJob) {
        body.appendChild(
          el('div', 'frontier-assayer-sub', `Finish your active contract (${activeJob.title}) before taking a horse delivery run.`)
        );
      } else if (st.horses.length < 2) {
        body.appendChild(
          el('div', 'frontier-assayer-sub', 'Not enough surplus horses in this corral right now for an inter-town delivery.')
        );
      } else {
        const destLoc = contractSystem?.pickCourierDestination(activeSettlementId);
        if (destLoc) {
          const box = el('div', 'frontier-assayer-box');
          const left = el('div');
          left.append(
            el('div', 'frontier-assayer-title', `🐴 Lead 2 Horses → ${destLoc.name} Stables`),
            el('div', 'frontier-assayer-sub', 'Tie 2 stable horses behind your mount in a lead string and guide them safely to the destination town.')
          );
          const acceptBtn = el('button', 'frontier-buy-btn', 'Accept Delivery ($22)');
          acceptBtn.type = 'button';
          acceptBtn.addEventListener('click', () => {
            const horses = stableSystem.checkoutDeliveryHorses(activeSettlementId, destLoc.id, 2);
            if (horses.length > 0) {
              contractSystem.startHorseDeliveryContract({
                originName: st.settlementName,
                destLoc,
                horseCount: horses.length,
                rewardCash: 22
              });
              close();
            }
          });
          box.append(left, acceptBtn);
          body.appendChild(box);
        }
      }
    }

    const foot = el('div', 'frontier-dialog-foot', 'All horses & wagons are real finite town stock · Press [Esc] to close');
    dlg.append(head, tabs, body, foot);
    modal.appendChild(dlg);
  }

  function open(settlementId) {
    if (isOpen || survivalState.isDead || controller.isInPortraitMode()) return;
    activeSettlementId = settlementId;
    isOpen = true;
    if (document.pointerLockElement) document.exitPointerLock?.();
    controller.keys?.clear();
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-active');
    render();
  }

  return {
    open,
    close,
    isOpen: () => isOpen
  };
}
