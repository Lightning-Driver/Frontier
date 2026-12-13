import { describeCharacterAppearance, sanitizeCharacterTraits } from '../character/characterSchema.js';
import {
  ACCENT_PALETTE,
  BELT_STYLES,
  BOOT_STYLES,
  CLOTHING_TEST_MODE_FREE,
  CLOTH_PALETTE_MAIN,
  COAT_STYLES,
  EYEWEAR_STYLES,
  GLOVE_STYLES,
  HAT_STYLES,
  LEATHER_PALETTE,
  NECKWEAR_STYLES,
  OUTFIT_PRESETS,
  PANTS_STYLES,
  SHIRT_STYLES,
  STARTER_OUTFIT,
  VEST_STYLES,
  computeOutfitConcealment,
  formatConcealmentTags,
  randomizeOutfit,
  sanitizeOutfit
} from '../character/clothingSchema.js';
import { CLOTHING_SLOTS, computeOutfitInsulation } from '../survival/survivalState.js';
import { formatMoney } from '../survival/itemCatalog.js';

const SHOP_TABS = [
  { id: 'presets', label: 'Outfits', cameraFocus: 'shop_full' },
  { id: 'head',    label: 'Hats',    cameraFocus: 'shop_head' },
  { id: 'tops',    label: 'Tops',    cameraFocus: 'shop_upper' },
  { id: 'coats',   label: 'Coats',   cameraFocus: 'shop_full' },
  { id: 'bottoms', label: 'Legs',    cameraFocus: 'shop_lower' },
  { id: 'boots',   label: 'Boots',   cameraFocus: 'shop_lower' }
];

const SHOP_CAM_PRESETS = [
  { id: 'shop_full',  label: 'Full Body' },
  { id: 'shop_head',  label: 'Head & Hat' },
  { id: 'shop_upper', label: 'Upper' },
  { id: 'shop_lower', label: 'Boots & Legs' },
  { id: 'shop_back',  label: 'Back' }
];

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function createOutfitterShop({ characterRig, controller, survivalState = null, audio = null, onOpenProvisions = null, onClose = null }) {
  const root = document.getElementById('outfitter-shop');
  if (!root) {
    throw new Error('Missing #outfitter-shop container in index.html');
  }

  let isOpen = false;
  let activeTab = 'presets';
  let activeCamPreset = 'shop_full';
  let currentShop = null;
  let outfitOnEnter = null;

  // =========================================================================
  // Root Overlay Structure (Left Open Fitting Stage + Right Wardrobe Drawer)
  // =========================================================================

  root.innerHTML = '';

  const stage = el('div', 'cc-stage');
  const heroIdentity = el('div', 'cc-hero-identity');
  const heroKicker = el('div', 'cc-kicker', 'Grand Eastern Outfitters · Fitting Room');
  const heroTitle = el('div', 'cc-hero-name', 'Frontier Wardrobe');
  const heroDesc = el('div', 'cc-hero-desc', '');
  const cashRibbon = el('div', 'shop-free-ribbon', 'Purse: $45.00 · Try on freely, pay only for new garments');
  heroIdentity.append(heroKicker, heroTitle, heroDesc, cashRibbon);
  stage.appendChild(heroIdentity);

  // Bottom Floating Fitting Camera Bar + Riding Pose Preview Toggle
  const viewportBarWrap = el('div', 'cc-viewport-bar-wrap');
  const viewportBar = el('div', 'cc-viewport-bar');

  const camGroup = el('div', 'cc-bar-group');
  const camButtons = new Map();
  for (const preset of SHOP_CAM_PRESETS) {
    const btn = el('button', 'cc-pill-btn', preset.label);
    btn.type = 'button';
    btn.addEventListener('click', () => setCamPreset(preset.id));
    camGroup.appendChild(btn);
    camButtons.set(preset.id, btn);
  }

  const rideDivider = el('div', 'cc-bar-divider');
  const ridePoseBtn = el('button', 'cc-pill-btn shop-ride-btn', 'Preview Riding Pose');
  ridePoseBtn.type = 'button';
  ridePoseBtn.title = 'Test how coats, ponchos, riding skirts & chaps drape on horseback!';
  ridePoseBtn.addEventListener('click', () => {
    const next = !controller.getShopPreviewMounted();
    controller.setShopPreviewMounted(next);
    ridePoseBtn.classList.toggle('active', next);
    if (next) setCamPreset('shop_full');
  });

  viewportBar.append(camGroup, rideDivider, ridePoseBtn);
  const dragHint = el('div', 'cc-drag-hint', 'Drag 3D view to spin 360° · Scroll to zoom · Esc to cancel unowned try-ons');
  viewportBarWrap.append(viewportBar, dragHint);
  stage.appendChild(viewportBarWrap);

  // Right-Hand Wardrobe Drawer
  const drawer = el('aside', 'cc-drawer');

  const drawerHeader = el('div', 'cc-drawer-header');
  const headerText = el('div');
  const drawerTitle = el('h2', 'cc-drawer-title', 'Outfitter Wardrobe');
  const drawerSub = el('div', 'cc-drawer-sub', '85+ garments · Owned pieces swap free');
  headerText.append(drawerTitle, drawerSub);

  const headerActions = el('div', 'cc-header-actions');
  const revertBtn = el('button', 'cc-icon-btn', 'Revert');
  revertBtn.type = 'button';
  revertBtn.title = 'Revert to the owned outfit you walked in wearing';
  revertBtn.addEventListener('click', () => {
    if (outfitOnEnter) {
      applyOutfitPatch({ ...outfitOnEnter }, true);
    }
  });

  const randBtn = el('button', 'cc-icon-btn', 'Try Random');
  randBtn.type = 'button';
  randBtn.addEventListener('click', () => {
    const nextOutfit = randomizeOutfit();
    applyOutfitPatch(nextOutfit, true);
  });

  const closeShopBtn = el('button', 'cc-icon-btn', 'Exit');
  closeShopBtn.type = 'button';
  closeShopBtn.title = 'Exit Fitting Room (cancels unowned try-ons)';
  closeShopBtn.addEventListener('click', () => close({ revertUnowned: true }));

  headerActions.append(revertBtn, randBtn, closeShopBtn);
  drawerHeader.append(headerText, headerActions);

  // Unified Store Department Switcher (Clothing [Active] | Provisions | Gunsmith | Sell Gold)
  const deptBar = el('div', 'shop-dept-bar');
  const deptClothing = el('button', 'shop-dept-btn active', '🧥 Clothing');
  deptClothing.type = 'button';
  const jumpDept = (tabId) => {
    const shopRef = currentShop;
    close({ revertUnowned: true, reopenLock: false });
    onOpenProvisions?.(shopRef, tabId);
  };
  const deptProv = el('button', 'shop-dept-btn', '🎒 Provisions');
  deptProv.type = 'button';
  deptProv.addEventListener('click', () => jumpDept('provisions'));
  const deptGuns = el('button', 'shop-dept-btn', '🔫 Gunsmith');
  deptGuns.type = 'button';
  deptGuns.addEventListener('click', () => jumpDept('gunsmith'));
  const deptGold = el('button', 'shop-dept-btn', '⚖️ Sell Gold');
  deptGold.type = 'button';
  deptGold.addEventListener('click', () => jumpDept('assayer'));
  deptBar.append(deptClothing, deptProv, deptGuns, deptGold);
  if (!onOpenProvisions) deptBar.style.display = 'none';

  // 6 Wardrobe Category Tabs
  const tabsBar = el('div', 'cc-tabs');
  const tabButtons = new Map();
  for (const tab of SHOP_TABS) {
    const btn = el('button', 'cc-tab-btn', tab.label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      activeTab = tab.id;
      tabButtons.forEach((b, id) => b.classList.toggle('active', id === activeTab));
      setCamPreset(tab.cameraFocus);
      renderActiveTab();
    });
    tabsBar.appendChild(btn);
    tabButtons.set(tab.id, btn);
  }

  const contentArea = el('div', 'cc-content');

  // Footer with Purchase / Wear CTA
  const footer = el('div', 'cc-footer');
  const summaryLine = el('div', 'shop-footer-summary', '');
  const doneBtn = el('button', 'cc-done-btn', 'Wear Owned Outfit & Exit');
  doneBtn.type = 'button';
  doneBtn.addEventListener('click', () => handleConfirmPurchase());
  footer.append(summaryLine, doneBtn);

  drawer.append(drawerHeader, deptBar, tabsBar, contentArea, footer);
  root.append(stage, drawer);

  // =========================================================================
  // Helpers & Economy Evaluation
  // =========================================================================

  function setCamPreset(presetId) {
    activeCamPreset = presetId;
    controller.setCreatorPreset(presetId);
    camButtons.forEach((btn, id) => btn.classList.toggle('active', id === presetId));
  }

  function getOutfit() {
    return sanitizeOutfit(characterRig.traits.outfit);
  }

  function getCartStatus(outfit = getOutfit()) {
    if (CLOTHING_TEST_MODE_FREE || !survivalState) {
      return { unowned: [], totalCost: 0, canAfford: true };
    }
    const { unowned, totalCost } = survivalState.getUnownedOutfitItems(outfit);
    return {
      unowned,
      totalCost,
      canAfford: survivalState.cash + 0.0001 >= totalCost
    };
  }

  function refreshIdentityBadge() {
    const t = sanitizeCharacterTraits(characterRig.traits);
    const o = t.outfit;
    const warmth = computeOutfitInsulation(o);
    const warmthLabel = warmth >= 22 ? 'Warm Winter Rig' : warmth >= 13 ? 'Trail Weather' : 'Light Fair-Weather';

    heroKicker.textContent = currentShop
      ? `${currentShop.title} · ${currentShop.settlementName || 'Frontier'}`
      : 'Frontier Outfitters · Fitting Room';
    const hiddenList = formatConcealmentTags(computeOutfitConcealment(o));
    const hidesNote = hiddenList.length > 0 ? ` · Hides: ${hiddenList.join(', ')}` : '';
    heroTitle.textContent = t.name;
    heroDesc.textContent = `Witness Report: ${describeCharacterAppearance(t)} · Insulation: ${warmthLabel} (${warmth})${hidesNote}`;

    const cash = survivalState ? survivalState.cash : 0;
    const cart = getCartStatus(o);

    if (CLOTHING_TEST_MODE_FREE || !survivalState) {
      cashRibbon.textContent = 'All Garments FREE — Test Mode · Horse-Riding Safe';
      summaryLine.textContent = 'Equipped items are free · Total: $0.00';
      doneBtn.disabled = false;
      doneBtn.textContent = 'Done — Wear Outfit & Exit Shop';
      return;
    }

    cashRibbon.textContent = `Cash on Hand: ${formatMoney(cash)} · Owned garments swap & dye free`;
    drawerSub.textContent = `Cash: ${formatMoney(cash)} · Try on freely before buying`;

    if (cart.unowned.length === 0) {
      summaryLine.textContent = 'All equipped pieces are already in your wardrobe · Total: $0.00';
      summaryLine.style.color = '#a6ebb4';
      doneBtn.disabled = false;
      doneBtn.style.opacity = '1';
      doneBtn.textContent = 'Done — Wear Outfit & Exit Shop';
    } else if (cart.canAfford) {
      const names = cart.unowned.map((u) => u.label).slice(0, 3).join(', ');
      const extra = cart.unowned.length > 3 ? ` +${cart.unowned.length - 3} more` : '';
      summaryLine.textContent = `${cart.unowned.length} new piece${cart.unowned.length > 1 ? 's' : ''}: ${names}${extra} · Total: ${formatMoney(cart.totalCost)}`;
      summaryLine.style.color = '#f7d59c';
      doneBtn.disabled = false;
      doneBtn.style.opacity = '1';
      doneBtn.textContent = `Buy & Wear (${formatMoney(cart.totalCost)})`;
    } else {
      const shortBy = cart.totalCost - cash;
      summaryLine.textContent = `Need ${formatMoney(cart.totalCost)} (${formatMoney(shortBy)} short) — Click Revert or pan gold to earn coin`;
      summaryLine.style.color = '#ff988a';
      doneBtn.disabled = true;
      doneBtn.style.opacity = '0.52';
      doneBtn.textContent = `Insufficient Funds (${formatMoney(cart.totalCost)})`;
    }
  }

  function applyOutfitPatch(patch, rerender = true) {
    const merged = sanitizeOutfit({ ...getOutfit(), ...patch });
    if (!patch.preset) merged.preset = 'custom';
    characterRig.applyOutfit(merged);
    refreshIdentityBadge();
    if (rerender) renderActiveTab();
  }

  function handleConfirmPurchase() {
    const current = getOutfit();
    if (CLOTHING_TEST_MODE_FREE || !survivalState) {
      close({ revertUnowned: false });
      return;
    }
    const res = survivalState.purchaseOutfitItems(current);
    if (!res.ok) {
      survivalState.pushToast(res.reason || 'Not enough cash.', 'danger');
      refreshIdentityBadge();
      return;
    }
    if (res.totalCost > 0) {
      audio?.foley?.playCoinClink?.();
      survivalState.pushToast(`Purchased ${res.purchased.length} garment${res.purchased.length > 1 ? 's' : ''} for ${formatMoney(res.totalCost)}.`, 'good');
    }
    outfitOnEnter = { ...current };
    close({ revertUnowned: false });
  }

  function makeSection(title, badge = '') {
    const sec = el('section', 'cc-section');
    const hdr = el('div', 'cc-section-header');
    hdr.appendChild(el('span', 'cc-section-title', title));
    if (badge) hdr.appendChild(el('span', 'shop-free-tag', badge));
    sec.appendChild(hdr);
    return sec;
  }

  function makeItemGrid(slotKey, items, currentId, onPick, cols = 2) {
    const grid = el('div', 'cc-choice-grid');
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    for (const item of items) {
      const owned = CLOTHING_TEST_MODE_FREE || !survivalState || survivalState.ownsClothing(slotKey, item.id);
      const btn = el('button', `cc-choice-btn shop-item-btn${item.id === currentId ? ' active' : ''}`);
      btn.type = 'button';
      const lblWrap = el('span', 'shop-item-label');
      lblWrap.textContent = item.label;
      if (Array.isArray(item.hides) && item.hides.length > 0) {
        const hideText = formatConcealmentTags(item.hides).slice(0, 3).join(', ');
        if (hideText) {
          const hideTag = el('span', '', ` · Hides ${hideText}`);
          hideTag.style.display = 'block';
          hideTag.style.fontSize = '10px';
          hideTag.style.color = '#a8d5ba';
          hideTag.style.fontWeight = '400';
          lblWrap.appendChild(hideTag);
        }
      }
      const priceText = owned ? (item.retailPrice === 0 ? 'FREE' : 'OWNED') : `$${item.retailPrice}`;
      const price = el('span', 'shop-item-price', priceText);
      if (!owned) {
        price.style.color = '#f7d59c';
      }
      btn.append(lblWrap, price);
      btn.addEventListener('click', () => {
        grid.querySelectorAll('.cc-choice-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        onPick(item.id);
      });
      grid.appendChild(btn);
    }
    return grid;
  }

  function makeSwatchPalette(palette, currentHex, onPick) {
    const wrap = el('div', 'cc-swatch-grid');
    const normCur = String(currentHex || '').toLowerCase();
    for (const item of palette) {
      const sw = el('button', `cc-swatch${item.hex.toLowerCase() === normCur ? ' active' : ''}`);
      sw.type = 'button';
      sw.title = item.label;
      sw.style.background = item.hex;
      sw.addEventListener('click', () => {
        wrap.querySelectorAll('.cc-swatch').forEach((s) => s.classList.remove('active'));
        sw.classList.add('active');
        onPick(item.hex);
      });
      wrap.appendChild(sw);
    }
    return wrap;
  }

  // =========================================================================
  // Tab Renderers (All 10 Clothing Slots + 12 Full Frontier Outfits)
  // =========================================================================

  function renderActiveTab() {
    contentArea.innerHTML = '';
    const o = getOutfit();

    if (activeTab === 'presets') {
      const sec = makeSection('1865 Full Frontier Outfits', 'TRY ON');
      const grid = el('div', 'shop-preset-grid');
      for (const p of OUTFIT_PRESETS) {
        const card = el('button', `shop-preset-card${o.preset === p.id ? ' active' : ''}`);
        card.type = 'button';
        const topRow = el('div', 'shop-preset-top');
        const presetCart = getCartStatus(p.outfit);
        const priceLabel = presetCart.totalCost <= 0 ? 'OWNED' : formatMoney(presetCart.totalCost);
        const priceEl = el('span', 'shop-item-price', priceLabel);
        if (presetCart.totalCost > 0) priceEl.style.color = '#f7d59c';
        topRow.append(el('span', 'shop-preset-name', p.label), priceEl);
        const tag = el('div', 'shop-preset-tag', p.tag);
        card.append(topRow, tag);
        card.addEventListener('click', () => {
          applyOutfitPatch({ ...p.outfit, preset: p.id, label: p.label }, true);
        });
        grid.appendChild(card);
      }
      sec.appendChild(grid);
      contentArea.appendChild(sec);

      const tip = el('div', 'cc-attire-note');
      tip.innerHTML = '<strong>Warmth Matters:</strong> Heavy coats, shearling vests, and scarves protect you from freezing nights in the Mountain Mining Ridges, while lighter wear keeps you cool in the Red-Rock Badlands.';
      contentArea.appendChild(tip);
      return;
    }

    if (activeTab === 'head') {
      const secHat = makeSection('Hats & Headwear (Hair Auto-Tucks)', '15 STYLES');
      secHat.appendChild(makeItemGrid('hat', HAT_STYLES, o.hat, (id) => {
        applyOutfitPatch({ hat: id }, false);
        setCamPreset('shop_head');
      }, 2));
      contentArea.appendChild(secHat);

      const secHatCol = makeSection('Hat Felt / Fabric Color (Free Dye)');
      secHatCol.appendChild(makeSwatchPalette(CLOTH_PALETTE_MAIN, o.hatColor, (hex) => applyOutfitPatch({ hatColor: hex }, false)));
      contentArea.appendChild(secHatCol);

      const secEye = makeSection('Eyewear & Face Masks', '7 STYLES');
      secEye.appendChild(makeItemGrid('eyewear', EYEWEAR_STYLES, o.eyewear, (id) => {
        applyOutfitPatch({ eyewear: id }, false);
        setCamPreset('shop_head');
      }, 2));
      contentArea.appendChild(secEye);

      const secNeck = makeSection('Neckwear & Ties', '7 STYLES');
      secNeck.appendChild(makeItemGrid('neckwear', NECKWEAR_STYLES, o.neckwear, (id) => {
        applyOutfitPatch({ neckwear: id }, false);
        setCamPreset('shop_upper');
      }, 2));
      contentArea.appendChild(secNeck);

      const secAcc = makeSection('Bandana / Ribbon / Scarf Accent Dye');
      secAcc.appendChild(makeSwatchPalette(ACCENT_PALETTE, o.accentColor, (hex) => applyOutfitPatch({ accentColor: hex }, false)));
      contentArea.appendChild(secAcc);
      return;
    }

    if (activeTab === 'tops') {
      const secShirt = makeSection('Shirts & Frontier Tops', '10 STYLES');
      secShirt.appendChild(makeItemGrid('shirt', SHIRT_STYLES, o.shirt, (id) => {
        applyOutfitPatch({ shirt: id }, false);
        setCamPreset('shop_upper');
      }, 2));
      contentArea.appendChild(secShirt);

      const secShirtCol = makeSection('Shirt Fabric Color');
      secShirtCol.appendChild(makeSwatchPalette(CLOTH_PALETTE_MAIN, o.shirtColor, (hex) => applyOutfitPatch({ shirtColor: hex }, false)));
      contentArea.appendChild(secShirtCol);

      const secVest = makeSection('Vests, Waistcoats & Bodices', '7 STYLES');
      secVest.appendChild(makeItemGrid('vest', VEST_STYLES, o.vest, (id) => {
        applyOutfitPatch({ vest: id }, false);
        setCamPreset('shop_upper');
      }, 2));
      contentArea.appendChild(secVest);

      const secVestCol = makeSection('Vest Color');
      secVestCol.appendChild(makeSwatchPalette(CLOTH_PALETTE_MAIN, o.vestColor, (hex) => applyOutfitPatch({ vestColor: hex }, false)));
      contentArea.appendChild(secVestCol);
      return;
    }

    if (activeTab === 'coats') {
      const secCoat = makeSection('Coats, Dusters, Ponchos & Capes', 'WARM & HORSE-SAFE');
      secCoat.appendChild(makeItemGrid('coat', COAT_STYLES, o.coat, (id) => {
        applyOutfitPatch({ coat: id }, false);
        setCamPreset('shop_full');
      }, 2));
      contentArea.appendChild(secCoat);

      const secCoatCol = makeSection('Coat / Poncho Base Dye');
      secCoatCol.appendChild(makeSwatchPalette(CLOTH_PALETTE_MAIN, o.coatColor, (hex) => applyOutfitPatch({ coatColor: hex }, false)));
      contentArea.appendChild(secCoatCol);

      const secAcc = makeSection('Poncho Stripe / Shawl Accent Dye');
      secAcc.appendChild(makeSwatchPalette(ACCENT_PALETTE, o.accentColor, (hex) => applyOutfitPatch({ accentColor: hex }, false)));
      contentArea.appendChild(secAcc);
      return;
    }

    if (activeTab === 'bottoms') {
      const secPants = makeSection('Trousers, Chaps & Riding Skirts', 'HORSE-SAFE');
      secPants.appendChild(makeItemGrid('pants', PANTS_STYLES, o.pants, (id) => {
        applyOutfitPatch({ pants: id }, false);
        setCamPreset('shop_lower');
      }, 2));
      contentArea.appendChild(secPants);

      const secPantsCol = makeSection('Trousers / Skirt Dye');
      secPantsCol.appendChild(makeSwatchPalette(CLOTH_PALETTE_MAIN, o.pantsColor, (hex) => applyOutfitPatch({ pantsColor: hex }, false)));
      contentArea.appendChild(secPantsCol);

      const secChapsCol = makeSection('Chaps Leather / Angora Wool Color');
      secChapsCol.appendChild(makeSwatchPalette(LEATHER_PALETTE, o.chapsColor, (hex) => applyOutfitPatch({ chapsColor: hex }, false)));
      contentArea.appendChild(secChapsCol);

      const secBelt = makeSection('Belts, Holsters, Bandoliers & Sashes', '7 STYLES');
      secBelt.appendChild(makeItemGrid('belt', BELT_STYLES, o.belt, (id) => {
        applyOutfitPatch({ belt: id }, false);
        setCamPreset('shop_full');
      }, 2));
      contentArea.appendChild(secBelt);

      const secBeltCol = makeSection('Belt & Holster Leather');
      secBeltCol.appendChild(makeSwatchPalette(LEATHER_PALETTE, o.beltColor, (hex) => applyOutfitPatch({ beltColor: hex }, false)));
      contentArea.appendChild(secBeltCol);
      return;
    }

    if (activeTab === 'boots') {
      const secBoots = makeSection('Frontier Boots & Spurs', '7 STYLES');
      secBoots.appendChild(makeItemGrid('boots', BOOT_STYLES, o.boots, (id) => {
        applyOutfitPatch({ boots: id }, false);
        setCamPreset('shop_lower');
      }, 2));
      contentArea.appendChild(secBoots);

      const secBootCol = makeSection('Boot Leather Color');
      secBootCol.appendChild(makeSwatchPalette(LEATHER_PALETTE, o.bootColor, (hex) => applyOutfitPatch({ bootColor: hex }, false)));
      contentArea.appendChild(secBootCol);

      const secGloves = makeSection('Gloves, Gauntlets & Bracers', '5 STYLES');
      secGloves.appendChild(makeItemGrid('gloves', GLOVE_STYLES, o.gloves, (id) => {
        applyOutfitPatch({ gloves: id }, false);
        setCamPreset('shop_upper');
      }, 2));
      contentArea.appendChild(secGloves);

      const secGloveCol = makeSection('Glove Leather Color');
      secGloveCol.appendChild(makeSwatchPalette(LEATHER_PALETTE, o.gloveColor, (hex) => applyOutfitPatch({ gloveColor: hex }, false)));
      contentArea.appendChild(secGloveCol);
    }
  }

  // =========================================================================
  // Open / Close Lifecycle & Escape Key
  // =========================================================================

  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      close({ revertUnowned: true });
    }
  });

  function open(shopInteractable) {
    if (isOpen) return;
    isOpen = true;
    currentShop = shopInteractable || { title: 'Frontier Outfitters', settlementName: 'Port Merrick' };
    outfitOnEnter = { ...getOutfit() };
    activeTab = 'presets';
    activeCamPreset = 'shop_full';

    drawerTitle.textContent = currentShop.title || 'Outfitter Wardrobe';
    ridePoseBtn.classList.remove('active');

    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('shop-active');

    controller.enterShop(currentShop);
    tabButtons.forEach((b, id) => b.classList.toggle('active', id === activeTab));
    camButtons.forEach((b, id) => b.classList.toggle('active', id === activeCamPreset));
    refreshIdentityBadge();
    renderActiveTab();
  }

  function close({ revertUnowned = true, reopenLock = true } = {}) {
    if (!isOpen) return;
    if (revertUnowned && !CLOTHING_TEST_MODE_FREE && survivalState && outfitOnEnter) {
      // Keep owned garments & color dyes, revert any unowned styles back to what was worn on entry
      const current = getOutfit();
      let changed = false;
      for (const slot of CLOTHING_SLOTS) {
        if (!survivalState.ownsClothing(slot, current[slot])) {
          current[slot] = outfitOnEnter[slot] || STARTER_OUTFIT[slot];
          changed = true;
        }
      }
      if (changed) {
        characterRig.applyOutfit(sanitizeOutfit(current));
      }
    }
    isOpen = false;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('shop-active');
    controller.exitShop();
    if (reopenLock) {
      controller.requestPointerLock();
    }
    onClose?.(getOutfit());
  }

  root.classList.add('hidden');
  root.setAttribute('aria-hidden', 'true');

  return {
    open,
    close,
    isOpen: () => isOpen
  };
}
