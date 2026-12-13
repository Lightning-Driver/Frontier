// 1865 Mercantile Provisions Counter, Gunsmith & Gold Assayer UI
// Accessed at every settlement's General Store / Outfitter counter (E) or from inside the Fitting Room.

import {
  GOLD_ITEM_IDS,
  SHOP_GUNSMITH_IDS,
  SHOP_PROVISIONS_IDS,
  formatMoney,
  getItemDef
} from '../survival/itemCatalog.js';
import { getGoldPanningClaims } from '../survival/goldPanning.js';

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function createProvisionsShop({ survivalState, controller, audio = null, onOpenWardrobe = null }) {
  const modal = document.getElementById('provisions-modal');
  if (!modal) {
    return { open: () => {}, close: () => {}, isOpen: () => false };
  }

  let isOpen = false;
  let activeTab = 'provisions';
  let currentShop = null;

  modal.innerHTML = '';
  const dialog = el('div', 'frontier-dialog');

  const header = el('div', 'frontier-dialog-head');
  const titleWrap = el('div');
  const titleEl = el('h2', '', 'Grand Eastern Mercantile');
  const subEl = el('div', 'frontier-dialog-sub', 'Provisions, Prospector Gear, Firearms & Gold Assaying');
  titleWrap.append(titleEl, subEl);

  const headRight = el('div', 'frontier-dialog-actions');
  const cashPill = el('div', 'frontier-cash-pill', '$45.00');
  const closeBtn = el('button', 'topo-btn', 'Close (Esc)');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => close());
  headRight.append(cashPill, closeBtn);
  header.append(titleWrap, headRight);

  const tabBar = el('div', 'frontier-tabs');
  const tabs = [
    { id: 'provisions', label: '🎒 Provisions & Gear' },
    { id: 'gunsmith',   label: '🔫 Gunsmith' },
    { id: 'clothing',   label: '🧥 Clothing & Outfitter ↗', isClothingJump: true },
    { id: 'assayer',    label: '⚖️ Sell Gold & Goods' },
    { id: 'claims',     label: '🗺️ Gold Claims Guide' }
  ];
  const tabBtns = new Map();
  for (const t of tabs) {
    const b = el('button', `frontier-tab-btn${t.isClothingJump ? ' clothing-tab' : ''}`, t.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (t.isClothingJump) {
        const shopRef = currentShop;
        close({ relock: false });
        onOpenWardrobe?.(shopRef);
        return;
      }
      activeTab = t.id;
      render();
    });
    tabBar.appendChild(b);
    tabBtns.set(t.id, b);
  }

  const body = el('div', 'frontier-dialog-body');
  const footer = el('div', 'frontier-dialog-foot');

  dialog.append(header, tabBar, body, footer);
  modal.appendChild(dialog);

  function renderBuyList(itemIds, emptyNote = '', sections = null) {
    const appendGrid = (ids) => {
      const grid = el('div', 'frontier-item-grid');
      for (const id of ids) {
        const def = getItemDef(id);
        if (!def) continue;
        const ownedQty = survivalState.getItemCount(id);
        const alreadyMax = def.isPack
          ? ownedQty >= (def.maxOwned || 3)
          : (def.unique && ownedQty > 0);
        const canAfford = survivalState.cash + 0.0001 >= def.price;

        const card = el('div', `frontier-item-card${ownedQty > 0 ? ' owned-card' : ''}`);
        const top = el('div', 'frontier-item-top');
        top.append(
          el('div', 'frontier-item-name', `${def.icon} ${def.name}`),
          el('div', 'frontier-item-price', formatMoney(def.price))
        );
        const desc = el('div', 'frontier-item-desc', def.description);
        const row = el('div', 'frontier-item-foot');
        let ownedText = ownedQty > 0 ? `Carried: ${ownedQty}` : 'Not carried';
        if (def.isPack) {
          ownedText = `Owned: ${ownedQty}/3 (Back: ${survivalState.playerPacks} · Horse: ${survivalState.horsePacks})`;
        } else if (def.category === 'weapon' && ownedQty > 0) {
          const loc = survivalState.getWeaponLocation(id);
          ownedText = `Location: ${loc === 'hand' ? 'In Hand' : loc === 'holster' ? 'Hip Holster' : loc === 'sling' ? 'Back Sling' : 'Horse Scabbard'}`;
        }
        row.appendChild(el('span', 'frontier-item-owned', ownedText));

        const buyBtn = el('button', `frontier-buy-btn${canAfford && !alreadyMax ? ' primary' : ''}`, alreadyMax ? (def.isPack ? 'Max 3 Packs' : 'Owned ✓') : `Buy ${formatMoney(def.price)}`);
        buyBtn.type = 'button';
        buyBtn.disabled = alreadyMax || !canAfford;
        buyBtn.addEventListener('click', () => {
          const res = survivalState.buyItem(id, 1);
          if (res.ok) {
            audio?.foley?.playCoinClink?.();
            const where = res.stowedOnHorse ? ' (stowed in Horse Pack)' : '';
            survivalState.pushToast(`Bought ${def.name}${where} (-${formatMoney(res.total)})`, 'good');
            render();
          } else {
            survivalState.pushToast(res.reason, 'danger');
          }
        });
        row.appendChild(buyBtn);

        card.append(top, desc, row);
        grid.appendChild(card);
      }
      body.appendChild(grid);
    };

    if (Array.isArray(sections) && sections.length > 0) {
      const used = new Set();
      for (const sec of sections) {
        const filtered = itemIds.filter((id) => sec.match(getItemDef(id)) && !used.has(id));
        if (filtered.length === 0) continue;
        filtered.forEach((id) => used.add(id));
        body.appendChild(el('div', 'frontier-section-label', sec.title));
        appendGrid(filtered);
      }
      const leftover = itemIds.filter((id) => !used.has(id));
      if (leftover.length > 0) {
        body.appendChild(el('div', 'frontier-section-label', 'Other Goods'));
        appendGrid(leftover);
      }
    } else {
      appendGrid(itemIds);
    }

    if (emptyNote) {
      body.appendChild(el('div', 'frontier-tip-box', emptyNote));
    }
  }

  function renderAssayer() {
    const goldTotal = survivalState.getTotalGoldValue();

    const banner = el('div', 'frontier-assayer-banner');
    const bLeft = el('div');
    bLeft.append(
      el('div', 'frontier-assayer-title', 'Brass Gold Scale & Frontier Assayer'),
      el('div', 'frontier-assayer-sub', goldTotal > 0
        ? `Assayer weighs your panned gold at ${formatMoney(goldTotal)} cash.`
        : 'Carry an Iron Gold Pan ($8) to any river bank or Gold Claim to pan gold flakes & nuggets!')
    );
    const sellAllBtn = el('button', 'frontier-buy-btn primary', goldTotal > 0 ? `Sell All Gold (+${formatMoney(goldTotal)})` : 'No Gold to Weigh');
    sellAllBtn.type = 'button';
    sellAllBtn.disabled = goldTotal <= 0;
    sellAllBtn.addEventListener('click', () => {
      const res = survivalState.sellAllGold();
      if (res.totalPieces > 0) {
        audio?.foley?.playCoinClink?.();
        survivalState.pushToast(`Assayer paid +${formatMoney(res.totalValue)} for ${res.totalPieces} gold piece${res.totalPieces > 1 ? 's' : ''}!`, 'good');
        render();
      }
    });
    banner.append(bLeft, sellAllBtn);
    body.appendChild(banner);

    const grid = el('div', 'frontier-item-grid');
    let any = false;
    const combinedSell = new Map();
    for (const [id, qty] of survivalState.inventory.entries()) {
      if (qty > 0) combinedSell.set(id, (combinedSell.get(id) || 0) + qty);
    }
    for (const [id, qty] of survivalState.horseInventory.entries()) {
      if (qty > 0) combinedSell.set(id, (combinedSell.get(id) || 0) + qty);
    }
    for (const [id, qty] of combinedSell.entries()) {
      if (qty <= 0) continue;
      const def = getItemDef(id);
      if (!def || !def.sellPrice) continue;
      any = true;
      const isGold = GOLD_ITEM_IDS.includes(id);

      const card = el('div', `frontier-item-card${isGold ? ' gold-card' : ''}`);
      const top = el('div', 'frontier-item-top');
      top.append(
        el('div', 'frontier-item-name', `${def.icon} ${def.name} ×${qty}`),
        el('div', 'frontier-item-price', `+${formatMoney(def.sellPrice)} ea`)
      );
      const desc = el('div', 'frontier-item-desc', def.description);
      const row = el('div', 'frontier-item-foot');
      row.appendChild(el('span', 'frontier-item-owned', `Stack Value: ${formatMoney(def.sellPrice * qty)}`));

      const sellBtn = el('button', 'frontier-buy-btn', `Sell 1 (+${formatMoney(def.sellPrice)})`);
      sellBtn.type = 'button';
      sellBtn.addEventListener('click', () => {
        const res = survivalState.sellItem(id, 1);
        if (res.ok) {
          audio?.foley?.playCoinClink?.();
          survivalState.pushToast(`Sold ${def.name} (+${formatMoney(res.value)})`, 'good');
          render();
        }
      });
      row.appendChild(sellBtn);
      card.append(top, desc, row);
      grid.appendChild(card);
    }

    if (any) {
      body.appendChild(grid);
    } else {
      body.appendChild(el('div', 'frontier-tip-box', 'Your satchel is empty. Pan for placer gold along rivers to earn steady coin!'));
    }
  }

  function renderClaimsGuide() {
    const intro = el('div', 'frontier-tip-box');
    intro.innerHTML =
      '<strong>Venturing West from the East:</strong> Buy an <strong>Iron Gold Pan ($8)</strong>, trail rations, and bandages here. ' +
      'Ride solo down the Western Highway, hitch your horse to a wagon, or follow a Settler Caravan west. ' +
      'Open the <strong>Survey Map (M)</strong> to see all <strong>◈ Gold Panning Claims</strong> — Eastern bars pay starter coin, while Scarlet Gorge and the Western Mountains hold Motherlode nuggets!';
    body.appendChild(intro);

    const list = el('div', 'frontier-claims-list');
    const claims = getGoldPanningClaims();
    const px = controller?.position?.x ?? 260;
    const pz = controller?.position?.z ?? 0;

    const sorted = [...claims].sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
    for (const c of sorted) {
      const distKm = (Math.hypot(c.x - px, c.z - pz) / 1000).toFixed(2);
      const row = el('div', 'frontier-claim-row');
      const left = el('div');
      left.append(
        el('div', 'frontier-claim-name', `◈ ${c.name} (${c.riverName})`),
        el('div', 'frontier-claim-hint', c.hint)
      );
      const right = el('div', 'frontier-claim-meta');
      right.append(
        el('span', 'frontier-claim-tier', `${c.tierLabel} · ${c.richness.toFixed(1)}×`),
        el('span', 'frontier-claim-dist', `${distKm} km away · ${Math.ceil(c.remainingRichPans)}/${c.maxPans} rich pans`)
      );
      row.append(left, right);
      list.appendChild(row);
    }
    body.appendChild(list);
  }

  function render() {
    if (!isOpen) return;
    const pSlots = `${survivalState.getPlayerUsedSlots()}/${survivalState.getPlayerSlotCapacity()}`;
    const hNote = survivalState.horsePacks > 0
      ? ` · Horse: ${survivalState.getHorseUsedSlots()}/${survivalState.getHorseSlotCapacity()}`
      : '';
    cashPill.textContent = `Cash: ${formatMoney(survivalState.cash)} · Pack: ${pSlots}${hNote}`;
    const goldTotal = survivalState.getTotalGoldValue();
    const assayerBtn = tabBtns.get('assayer');
    if (assayerBtn) {
      assayerBtn.textContent = goldTotal > 0 ? `⚖️ Sell Gold (+${formatMoney(goldTotal)})` : '⚖️ Sell Gold & Goods';
    }
    const clothingTabBtn = tabBtns.get('clothing');
    if (clothingTabBtn) {
      clothingTabBtn.style.display = onOpenWardrobe ? 'inline-flex' : 'none';
    }
    tabBtns.forEach((b, id) => b.classList.toggle('active', id === activeTab));
    body.innerHTML = '';

    if (activeTab === 'provisions') {
      if (onOpenWardrobe) {
        const clothPromo = el('div', 'frontier-clothing-callout');
        clothPromo.innerHTML =
          '<div><div class="fcc-title">🧥 Looking for Hats, Coats, Boots &amp; Disguises?</div>' +
          '<div class="fcc-sub">Try on 85+ 1865 garments in our 3D Fitting Room — warmer coats protect against mountain nights, and hats/masks alter witness descriptions.</div></div>';
        const openClothBtn = el('button', 'frontier-buy-btn primary', 'Open Clothing Fitting Room →');
        openClothBtn.type = 'button';
        openClothBtn.addEventListener('click', () => {
          const shopRef = currentShop;
          close({ relock: false });
          onOpenWardrobe?.(shopRef);
        });
        clothPromo.appendChild(openClothBtn);
        body.appendChild(clothPromo);
      }
      renderBuyList(
        SHOP_PROVISIONS_IDS,
        'Start Here: Buy a Canvas Trail Pack ($10) to wear on your back (+16 load) — or extra packs for your horse! Then stock a Canteen, rations, and an Iron Gold Pan ($8).',
        [
          { title: 'Packs, Camp & Frontier Tools', match: (d) => d && (d.isPack || d.category === 'tool' || d.category === 'camp' || d.category === 'gear') },
          { title: 'Food, Drink & Medical Supplies', match: (d) => d && (d.category === 'food' || d.category === 'drink' || d.category === 'medical') }
        ]
      );
    } else if (activeTab === 'gunsmith') {
      renderBuyList(
        SHOP_GUNSMITH_IDS,
        'Physical Carry: Revolvers holster on your hip with a Leather Holster ($8). Rifles & Shotguns cannot hide in pockets — sling one across your back with a Leather Shoulder Sling ($6) or stow a spare in a Horse Saddle Scabbard ($12)!',
        [
          { title: 'Holsters, Slings & Scabbards (Carry Rigs)', match: (d) => d && (d.category === 'carry' || d.category === 'gear') },
          { title: '1865 Firearms', match: (d) => d && d.category === 'weapon' },
          { title: 'Ammunition Cartridges', match: (d) => d && d.category === 'ammo' }
        ]
      );
    } else if (activeTab === 'assayer') {
      renderAssayer();
    } else {
      renderClaimsGuide();
    }

    footer.textContent = `Open Satchel anytime with [I] to eat, drink, bandage wounds, or pitch a campfire · Press [M] for the 40 km Frontier Map`;
  }

  function open(shopInteractable, initialTab = 'provisions') {
    if (isOpen || survivalState.isDead) return;
    isOpen = true;
    currentShop = shopInteractable || { title: 'Grand Eastern Mercantile', settlementName: 'Port Merrick' };
    activeTab = initialTab;
    titleEl.textContent = currentShop.title || 'Frontier Mercantile';
    subEl.textContent = `${currentShop.settlementName || 'Frontier'} · Provisions, Gunsmith, Clothing & Gold Assayer`;

    if (document.pointerLockElement) document.exitPointerLock?.();
    controller.keys?.clear();
    modal.classList.add('visible');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-active');
    render();
  }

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

  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  return {
    open,
    close,
    isOpen: () => isOpen,
    render
  };
}
