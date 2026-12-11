// 1865 Indoor Barber & Tonsorial Parlor UI
// Only accessible inside town Barber Shop buildings (E at the barber chair)!
// Uses the indoor fitting camera (`shop_head`) so the player can preview shaves,
// beard styling, haircuts, and pomade/dye — and see live Witness Description updates.

import {
  BEARD_STYLES,
  HAIR_COLORS,
  HAIR_STYLES,
  describeCharacterAppearance,
  sanitizeCharacterTraits
} from '../character/characterSchema.js';
import { formatMoney } from '../survival/itemCatalog.js';

const PRICES = Object.freeze({
  beard: 1.5,
  hair: 2.0,
  hairColor: 3.0
});

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function createBarberShop({ characterRig, controller, survivalState = null, audio = null, onClose = null }) {
  const root = document.getElementById('barber-shop');
  if (!root) {
    return { open: () => {}, close: () => {}, isOpen: () => false };
  }

  let isOpen = false;
  let activeTab = 'beard';
  let currentShop = null;
  let snapshotOnEnter = null;

  root.innerHTML = '';

  const stage = el('div', 'cc-stage');
  const heroIdentity = el('div', 'cc-hero-identity');
  const heroKicker = el('div', 'cc-kicker', '1865 Tonsorial & Shaving Parlor');
  const heroTitle = el('div', 'cc-hero-name', 'Town Barber Shop');
  const heroDesc = el('div', 'cc-hero-desc', '');
  const cashRibbon = el('div', 'shop-free-ribbon', 'Hot-towel shaves ($1.50), haircuts ($2.00) & hair dye ($3.00)');
  heroIdentity.append(heroKicker, heroTitle, heroDesc, cashRibbon);
  stage.appendChild(heroIdentity);

  const viewportBarWrap = el('div', 'cc-viewport-bar-wrap');
  const viewportBar = el('div', 'cc-viewport-bar');
  const camGroup = el('div', 'cc-bar-group');
  const camPresets = [
    { id: 'shop_head', label: 'Face & Beard' },
    { id: 'profile', label: 'Side Profile' },
    { id: 'shop_upper', label: 'Upper Body' },
    { id: 'shop_back', label: 'Back Hair' }
  ];
  const camBtns = new Map();
  let activeCam = 'shop_head';
  for (const preset of camPresets) {
    const b = el('button', 'cc-pill-btn', preset.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      activeCam = preset.id;
      controller.setCreatorPreset(preset.id);
      syncCamBtns();
    });
    camBtns.set(preset.id, b);
    camGroup.appendChild(b);
  }
  const dragHint = el('span', 'cc-drag-hint', 'Drag viewport to inspect · Hat removed in chair');
  viewportBar.append(camGroup, dragHint);
  viewportBarWrap.appendChild(viewportBar);
  stage.appendChild(viewportBarWrap);

  const drawer = el('aside', 'cc-drawer');
  const header = el('div', 'cc-header');
  const hTop = el('div', 'cc-header-top');
  const hTitleWrap = el('div');
  const hTitle = el('h1', '', 'Barber Chair');
  const hSub = el('div', 'cc-subtitle', 'Clean shaves & proper cuts change how witnesses recognize you');
  hTitleWrap.append(hTitle, hSub);
  const revertBtn = el('button', 'cc-mini-btn', 'Revert');
  revertBtn.type = 'button';
  revertBtn.addEventListener('click', () => {
    if (!snapshotOnEnter) return;
    applyPreviewTraits({
      beardStyle: snapshotOnEnter.beardStyle,
      hairStyle: snapshotOnEnter.hairStyle,
      hairColor: snapshotOnEnter.hairColor
    });
    renderTab();
    syncHeader();
  });
  hTop.append(hTitleWrap, revertBtn);

  const tabsEl = el('div', 'cc-tabs');
  const tabDefs = [
    { id: 'beard', label: 'Shave & Beard ($1.50)' },
    { id: 'hair', label: 'Haircut ($2.00)' },
    { id: 'color', label: 'Dye & Pomade ($3.00)' }
  ];
  const tabBtns = new Map();
  for (const t of tabDefs) {
    const b = el('button', 'cc-tab', t.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      activeTab = t.id;
      renderTab();
      syncHeader();
    });
    tabBtns.set(t.id, b);
    tabsEl.appendChild(b);
  }
  header.append(hTop, tabsEl);

  const body = el('div', 'cc-body');
  const footer = el('div', 'cc-footer');
  const witnessBox = el('div', 'cc-witness-box');
  const btnRow = el('div', 'cc-footer-actions');

  const cancelBtn = el('button', 'cc-mini-btn', 'Leave (Esc)');
  cancelBtn.type = 'button';
  cancelBtn.style.padding = '10px 14px';
  cancelBtn.addEventListener('click', () => close({ commit: false }));

  const payBtn = el('button', 'cc-start-btn', 'No Changes');
  payBtn.type = 'button';
  payBtn.addEventListener('click', () => {
    const { total, summary } = computeCart();
    if (total <= 0) {
      close({ commit: true });
      return;
    }
    if (survivalState && !survivalState.spendCash(total)) {
      survivalState.pushToast(`Need ${formatMoney(total)} (have ${formatMoney(survivalState.cash)}) for the barber.`, 'danger');
      return;
    }
    snapshotOnEnter = {
      ...snapshotOnEnter,
      beardStyle: characterRig.traits.beardStyle,
      hairStyle: characterRig.traits.hairStyle,
      hairColor: characterRig.traits.hairColor
    };
    audio?.foley?.playCoinClink?.();
    survivalState?.pushToast?.(`Barber finished: ${summary} (-${formatMoney(total)}). Witnesses will have a harder time matching your old look!`, 'good');
    close({ commit: true });
  });

  btnRow.append(cancelBtn, payBtn);
  footer.append(witnessBox, btnRow);
  drawer.append(header, body, footer);
  root.append(stage, drawer);

  function syncCamBtns() {
    camBtns.forEach((b, id) => b.classList.toggle('active', id === activeCam));
  }

  function applyPreviewTraits(patch) {
    const merged = sanitizeCharacterTraits({
      ...characterRig.traits,
      ...patch,
      outfit: {
        ...characterRig.traits.outfit,
        hat: 'none',
        eyewear: characterRig.traits.outfit?.eyewear === 'bandana_mask' ? 'none' : (characterRig.traits.outfit?.eyewear || 'none')
      }
    });
    characterRig.applyTraits(merged);
  }

  function computeCart() {
    if (!snapshotOnEnter) return { total: 0, summary: '' };
    const t = characterRig.traits;
    let total = 0;
    const parts = [];
    if (t.beardStyle !== snapshotOnEnter.beardStyle) {
      total += PRICES.beard;
      const bObj = BEARD_STYLES.find((x) => x.id === t.beardStyle);
      parts.push(t.beardStyle === 'none' ? 'Clean Shave' : (bObj?.label || 'Beard Trim'));
    }
    if (t.hairStyle !== snapshotOnEnter.hairStyle) {
      total += PRICES.hair;
      const hObj = HAIR_STYLES.find((x) => x.id === t.hairStyle);
      parts.push(hObj?.label || 'Haircut');
    }
    if (String(t.hairColor).toLowerCase() !== String(snapshotOnEnter.hairColor).toLowerCase()) {
      total += PRICES.hairColor;
      const cObj = HAIR_COLORS.find((x) => x.hex.toLowerCase() === String(t.hairColor).toLowerCase());
      parts.push(`${cObj?.label || 'Dyed'} Hair`);
    }
    return { total, summary: parts.join(' + ') };
  }

  function syncHeader() {
    tabBtns.forEach((b, id) => b.classList.toggle('active', id === activeTab));
    const { total, summary } = computeCart();
    const cash = survivalState ? survivalState.cash : 0;
    if (cashRibbon) {
      cashRibbon.textContent = total > 0
        ? `Purse: ${formatMoney(cash)} · Barber Bill: ${formatMoney(total)} (${summary})`
        : `Purse: ${formatMoney(cash)} · Preview any style in the mirror before paying`;
    }
    if (heroDesc) {
      heroDesc.textContent = `${characterRig.traits.name || 'Traveler'} · ${currentShop?.settlementName || 'Frontier Town'}`;
    }
    // Show what witnesses will describe once hat/outfit goes back on!
    const withHatBack = sanitizeCharacterTraits({
      ...characterRig.traits,
      outfit: snapshotOnEnter ? { ...snapshotOnEnter.outfit } : characterRig.traits.outfit
    });
    witnessBox.innerHTML = `<strong>Witness Description After Leaving Chair:</strong> ${describeCharacterAppearance(withHatBack)}`;
    if (total <= 0) {
      payBtn.textContent = 'Step Out of Chair';
      payBtn.disabled = false;
    } else if (survivalState && cash + 0.001 < total) {
      payBtn.textContent = `Need ${formatMoney(total)}`;
      payBtn.disabled = true;
    } else {
      payBtn.textContent = `Pay ${formatMoney(total)} & Apply`;
      payBtn.disabled = false;
    }
  }

  function renderTab() {
    body.innerHTML = '';
    const t = characterRig.traits;

    if (activeTab === 'beard') {
      const sec = el('div', 'cc-section');
      sec.appendChild(el('div', 'cc-section-title', 'Hot-Towel Shave & Facial Hair ($1.50)'));
      const grid = el('div', 'cc-choice-grid');
      for (const b of BEARD_STYLES) {
        const isCur = t.beardStyle === b.id;
        const isOrig = snapshotOnEnter?.beardStyle === b.id;
        const btn = el('button', `cc-choice-btn${isCur ? ' active' : ''}`, isOrig ? `${b.label} (Current)` : b.label);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          applyPreviewTraits({ beardStyle: b.id });
          renderTab();
          syncHeader();
        });
        grid.appendChild(btn);
      }
      sec.appendChild(grid);
      body.appendChild(sec);
    } else if (activeTab === 'hair') {
      const sec = el('div', 'cc-section');
      sec.appendChild(el('div', 'cc-section-title', 'Precision Barber Haircuts ($2.00)'));
      const grid = el('div', 'cc-choice-grid');
      for (const h of HAIR_STYLES) {
        const isCur = t.hairStyle === h.id;
        const isOrig = snapshotOnEnter?.hairStyle === h.id;
        const btn = el('button', `cc-choice-btn${isCur ? ' active' : ''}`, isOrig ? `${h.label} (Current)` : h.label);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          applyPreviewTraits({ hairStyle: h.id });
          renderTab();
          syncHeader();
        });
        grid.appendChild(btn);
      }
      sec.appendChild(grid);
      body.appendChild(sec);
    } else if (activeTab === 'color') {
      const sec = el('div', 'cc-section');
      sec.appendChild(el('div', 'cc-section-title', 'Barber Hair Dye & Tonic ($3.00)'));
      const row = el('div', 'cc-swatch-grid');
      for (const c of HAIR_COLORS) {
        const sw = el('button', `cc-swatch${String(t.hairColor).toLowerCase() === c.hex.toLowerCase() ? ' active' : ''}`);
        sw.type = 'button';
        sw.style.background = c.hex;
        sw.title = c.label;
        sw.addEventListener('click', () => {
          applyPreviewTraits({ hairColor: c.hex });
          renderTab();
          syncHeader();
        });
        row.appendChild(sw);
      }
      sec.appendChild(row);
      body.appendChild(sec);
    }
  }

  function open(shop) {
    if (isOpen || !shop) return;
    isOpen = true;
    currentShop = shop;
    snapshotOnEnter = {
      beardStyle: characterRig.traits.beardStyle,
      hairStyle: characterRig.traits.hairStyle,
      hairColor: characterRig.traits.hairColor,
      outfit: { ...(characterRig.traits.outfit || {}) }
    };
    activeTab = 'beard';
    activeCam = 'shop_head';
    heroTitle.textContent = shop.title || 'Town Barber Shop';
    heroKicker.textContent = `${shop.settlementName || 'Frontier'} · Tonsorial & Shaving Parlor`;

    // Temporarily remove hat/bandana mask in the barber chair so player clearly sees hair & beard!
    applyPreviewTraits({});
    document.body.classList.add('shop-active');
    controller.enterShop(shop);
    controller.setCreatorPreset('shop_head');
    syncCamBtns();
    renderTab();
    syncHeader();

    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
  }

  function close({ commit = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    if (snapshotOnEnter) {
      const finalTraits = sanitizeCharacterTraits({
        ...characterRig.traits,
        beardStyle: commit ? characterRig.traits.beardStyle : snapshotOnEnter.beardStyle,
        hairStyle: commit ? characterRig.traits.hairStyle : snapshotOnEnter.hairStyle,
        hairColor: commit ? characterRig.traits.hairColor : snapshotOnEnter.hairColor,
        outfit: { ...snapshotOnEnter.outfit }
      });
      characterRig.applyTraits(finalTraits);
    }
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('shop-active');
    controller.exitShop();
    controller.requestPointerLock();
    onClose?.();
  }

  window.addEventListener('keydown', (e) => {
    if (isOpen && e.code === 'Escape') {
      e.preventDefault();
      close({ commit: false });
    }
  });

  return {
    open,
    close,
    isOpen: () => isOpen
  };
}
