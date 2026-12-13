import {
  BEARD_STYLES,
  BUILD_PRESETS,
  CHARACTER_PRESETS,
  DEFAULT_CHARACTER_TRAITS,
  EYE_COLORS,
  EYE_SHAPES,
  EYEBROW_STYLES,
  EYELASH_OPTIONS,
  EXPRESSION_OPTIONS,
  FACE_MARK_OPTIONS,
  FACE_SHAPES,
  FRECKLE_OPTIONS,
  GENDER_OPTIONS,
  HAIR_COLORS,
  HAIR_STYLES,
  NOSE_STYLES,
  POSTURE_OPTIONS,
  SCAR_OPTIONS,
  SKIN_TONES,
  STARTER_OUTFIT,
  describeCharacterAppearance,
  formatHeightImperial,
  generateFrontierName,
  randomizeCharacterTraits,
  sanitizeCharacterTraits
} from '../character/characterSchema.js';

import {
  DEFAULT_HORSE_TRAITS,
  HORSE_BUILD_PRESETS,
  HORSE_COAT_COLORS,
  HORSE_EYE_COLORS,
  HORSE_FACE_MARKINGS,
  HORSE_FEATHERING_OPTIONS,
  HORSE_HEAD_PROFILES,
  HORSE_HOOF_COLORS,
  HORSE_LEG_MARKINGS,
  HORSE_MANE_COLORS,
  HORSE_MANE_STYLES,
  HORSE_PATTERNS,
  HORSE_PATTERN_COLORS,
  HORSE_PRESETS,
  HORSE_TAIL_STYLES,
  STARTER_TACK,
  describeHorseAppearance,
  formatHorseHands,
  generateHorseName,
  getBreedStats,
  randomizeHorseTraits,
  sanitizeHorseTraits
} from '../character/horseSchema.js';

const TRAVELER_TABS = [
  { id: 'body',  label: 'Body',  cameraFocus: 'full' },
  { id: 'skin',  label: 'Skin',  cameraFocus: 'face' },
  { id: 'face',  label: 'Face',  cameraFocus: 'face' },
  { id: 'eyes',  label: 'Eyes',  cameraFocus: 'face' },
  { id: 'hair',  label: 'Hair',  cameraFocus: 'upper' },
  { id: 'beard', label: 'Beard', cameraFocus: 'face' }
];

const HORSE_TABS = [
  { id: 'h_shape',    label: 'Shape',       cameraFocus: 'horse_side' },
  { id: 'h_coat',     label: 'Coat',        cameraFocus: 'horse_side' },
  { id: 'h_markings', label: 'Markings',    cameraFocus: 'horse_head' },
  { id: 'h_mane',     label: 'Mane & Eyes', cameraFocus: 'horse_side' }
];

const TRAVELER_CAM_PRESETS = [
  { id: 'full',    label: 'Full Body' },
  { id: 'face',    label: 'Face' },
  { id: 'profile', label: 'Profile' },
  { id: 'back',    label: 'Back' },
  { id: 'pair',    label: 'Pair' }
];

const HORSE_CAM_PRESETS = [
  { id: 'horse_side',  label: 'Side' },
  { id: 'horse_head',  label: 'Head' },
  { id: 'horse_front', label: 'Front' },
  { id: 'horse_rear',  label: 'Rear' },
  { id: 'pair',        label: 'Pair' }
];

const LIGHT_PREVIEW_PRESETS = [
  { label: 'Morning', hour: 7.75 },
  { label: 'Noon',    hour: 12.4 },
  { label: 'Golden',  hour: 17.55 },
  { label: 'Dusk',    hour: 19.1 }
];

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function createCharacterCreator({
  characterRig,
  horseRig = null,
  controller,
  lighting,
  savedRun = null,
  onResumeSavedRun = null,
  onDiscardSavedRun = null,
  onDone = null
}) {
  const root = document.getElementById('character-creator');
  if (!root) {
    throw new Error('Missing #character-creator container in index.html');
  }

  let traits = sanitizeCharacterTraits(characterRig.traits);
  let horseTraits = horseRig ? sanitizeHorseTraits(horseRig.traits) : sanitizeHorseTraits(DEFAULT_HORSE_TRAITS);
  let activeEntity = 'traveler'; // 'traveler' | 'horse'
  let activeTravelerTab = 'body';
  let activeHorseTab = 'h_shape';
  let activeCamPreset = 'full';
  let selectedStartView = controller.gameplayViewMode || 'third_person';
  let isOpen = true;

  root.innerHTML = '';

  // 1. Top-Left Frontier Title & Live Witness Identity Card (Traveler + Horse)
  const heroCard = el('div', 'cc-hero-card');
  const heroEyebrow = el('div', 'cc-eyebrow', 'PORT MERRICK ARRIVAL · 1865');
  const heroTitle = el('h1', 'cc-title', 'FRONTIER');
  const heroNameLine = el('div', 'cc-hero-name');
  const heroWitness = el('div', 'cc-hero-witness');
  const heroHorseLine = el('div', 'cc-hero-horse');
  heroCard.append(heroEyebrow, heroTitle, heroNameLine, heroWitness, heroHorseLine);
  root.appendChild(heroCard);

  // 2. Bottom Floating Camera, Hitbox Preview & Lighting Bar
  const viewportBarWrap = el('div', 'cc-viewport-bar-wrap');
  const viewportBar = el('div', 'cc-viewport-bar');

  const camBtnGroup = el('div', 'cc-bar-group');
  let camButtons = new Map();

  const barDivider1 = el('div', 'cc-bar-divider');

  const hitboxBtn = el('button', 'cc-pill-btn cc-hitbox-btn', 'Hitboxes');
  hitboxBtn.type = 'button';
  hitboxBtn.title = 'Preview anatomical hitboxes (H during gameplay)';
  hitboxBtn.addEventListener('click', () => {
    controller.toggleHitboxDebug();
    hitboxBtn.classList.toggle('active', controller.hitboxDebug);
  });

  const barDivider2 = el('div', 'cc-bar-divider');

  const lightBtnGroup = el('div', 'cc-bar-group');
  const lightButtons = [];
  for (const lp of LIGHT_PREVIEW_PRESETS) {
    const btn = el('button', `cc-pill-btn cc-light-btn${lp.hour === 7.75 ? ' active' : ''}`, lp.label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      lighting.setTimeHours(lp.hour);
      lightButtons.forEach((b) => b.classList.toggle('active', b === btn));
    });
    lightBtnGroup.appendChild(btn);
    lightButtons.push(btn);
  }

  viewportBar.append(camBtnGroup, barDivider1, hitboxBtn, barDivider2, lightBtnGroup);
  const dragHint = el('div', 'cc-drag-hint', 'Drag 3D view to rotate 360° · Scroll to zoom');
  viewportBarWrap.append(viewportBar, dragHint);
  root.appendChild(viewportBarWrap);

  // 3. Right-Hand Customization Drawer
  const drawer = el('aside', 'cc-drawer');

  const drawerHeader = el('div', 'cc-drawer-header');
  const headerTitleWrap = el('div');
  const drawerTitleEl = el('h2', 'cc-drawer-title', 'Character Creation');
  const drawerSubEl = el('div', 'cc-drawer-sub', 'Craft your traveler & starting frontier horse');
  headerTitleWrap.append(drawerTitleEl, drawerSubEl);

  const headerActions = el('div', 'cc-header-actions');
  const randBtn = el('button', 'cc-icon-btn', 'Randomize');
  randBtn.type = 'button';
  randBtn.title = 'Randomize current traveler or horse';
  randBtn.addEventListener('click', () => {
    if (activeEntity === 'horse') {
      updateHorseTraits(randomizeHorseTraits('all', horseTraits), true);
    } else {
      updateTraits(randomizeCharacterTraits('all', traits), true);
    }
  });
  const resetBtn = el('button', 'cc-icon-btn', 'Reset');
  resetBtn.type = 'button';
  resetBtn.addEventListener('click', () => {
    if (activeEntity === 'horse') {
      updateHorseTraits({ ...DEFAULT_HORSE_TRAITS }, true);
    } else {
      updateTraits({ ...DEFAULT_CHARACTER_TRAITS }, true);
    }
  });
  headerActions.append(randBtn, resetBtn);
  drawerHeader.append(headerTitleWrap, headerActions);

  // Top-level Saved Run Resume Card (shown when a living cached run exists in localStorage!)
  let resumeCard = null;
  if (savedRun && onResumeSavedRun) {
    resumeCard = el('div', 'cc-resume-card');
    const rName = savedRun.characterTraits?.name || 'Frontier Traveler';
    const rDay = Math.max(1, Math.floor(savedRun.survival?.daysSurvived || 1));
    const rCash = Number(savedRun.survival?.cash ?? 0).toFixed(2);
    const rLoc = savedRun.locationTitle || 'The Frontier';
    const rHead = el('div', 'cc-resume-title', `Resume Saved Journey — ${rName}`);
    const rSub = el('div', 'cc-resume-sub', `Day ${rDay} · ${rLoc} · Cash $${rCash} · HP ${Math.round(savedRun.survival?.health ?? 100)}`);
    const rBtns = el('div', 'cc-resume-actions');
    const btnResume = el('button', 'cc-resume-btn', '▶ Resume Journey');
    btnResume.type = 'button';
    btnResume.addEventListener('click', () => {
      onResumeSavedRun(savedRun);
    });
    const btnDiscard = el('button', 'cc-icon-btn', 'Discard Save');
    btnDiscard.type = 'button';
    btnDiscard.title = 'Delete cached run and create a brand-new traveler';
    btnDiscard.addEventListener('click', () => {
      onDiscardSavedRun?.();
      resumeCard?.remove();
      resumeCard = null;
    });
    rBtns.append(btnResume, btnDiscard);
    resumeCard.append(rHead, rSub, rBtns);
  }

  // Top-level Traveler | Horse Switcher
  const entitySwitch = el('div', 'cc-entity-switch');
  const btnTravelerEntity = el('button', 'cc-entity-btn active', 'Traveler');
  const btnHorseEntity = el('button', 'cc-entity-btn', 'Starting Horse');
  btnTravelerEntity.type = 'button';
  btnHorseEntity.type = 'button';
  btnTravelerEntity.addEventListener('click', () => setEntity('traveler'));
  btnHorseEntity.addEventListener('click', () => setEntity('horse'));
  entitySwitch.append(btnTravelerEntity, btnHorseEntity);

  // Category Tabs Bar (rebuilds cleanly when toggling Traveler <-> Horse)
  const tabsBar = el('nav', 'cc-tabs');
  let tabButtons = new Map();

  // Scrollable Tab Content Area
  const contentArea = el('div', 'cc-content');

  // Sticky Drawer Footer
  const footer = el('div', 'cc-footer');

  const viewRow = el('div', 'cc-view-row');
  const viewLabelWrap = el('div', 'cc-view-label-wrap');
  viewLabelWrap.append(
    el('span', 'cc-view-label', 'Start Perspective'),
    el('span', 'cc-view-hint', 'V switch view · E mount horse')
  );
  const viewSwitch = el('div', 'cc-segmented');
  const btnFirst = el('button', `cc-seg-btn${selectedStartView === 'first_person' ? ' active' : ''}`, '1st Person');
  const btnThird = el('button', `cc-seg-btn${selectedStartView === 'third_person' ? ' active' : ''}`, '3rd Person');
  btnFirst.type = 'button';
  btnThird.type = 'button';

  const setStartView = (mode) => {
    selectedStartView = mode;
    controller.setPreferredGameplayView(mode);
    btnFirst.classList.toggle('active', mode === 'first_person');
    btnThird.classList.toggle('active', mode === 'third_person');
  };
  btnFirst.addEventListener('click', () => setStartView('first_person'));
  btnThird.addEventListener('click', () => setStartView('third_person'));
  viewSwitch.append(btnFirst, btnThird);
  viewRow.append(viewLabelWrap, viewSwitch);

  const doneBtn = el('button', 'cc-done-btn', 'Done — Enter Frontier');
  doneBtn.type = 'button';
  doneBtn.id = 'cc-done-btn';
  doneBtn.addEventListener('click', () => finishCreation());

  footer.append(viewRow, doneBtn);
  drawer.append(drawerHeader);
  if (resumeCard) drawer.append(resumeCard);
  drawer.append(entitySwitch, tabsBar, contentArea, footer);
  root.appendChild(drawer);

  // =========================================================================
  // Core Navigation & State Sync
  // =========================================================================

  function renderCameraBar() {
    camBtnGroup.innerHTML = '';
    camButtons = new Map();
    const list = activeEntity === 'horse' ? HORSE_CAM_PRESETS : TRAVELER_CAM_PRESETS;
    for (const preset of list) {
      const btn = el('button', `cc-pill-btn${preset.id === activeCamPreset ? ' active' : ''}`, preset.label);
      btn.type = 'button';
      btn.addEventListener('click', () => setCamPreset(preset.id));
      camBtnGroup.appendChild(btn);
      camButtons.set(preset.id, btn);
    }
  }

  function renderTabsBar() {
    tabsBar.innerHTML = '';
    tabButtons = new Map();
    const list = activeEntity === 'horse' ? HORSE_TABS : TRAVELER_TABS;
    const current = activeEntity === 'horse' ? activeHorseTab : activeTravelerTab;
    tabsBar.style.gridTemplateColumns = `repeat(${list.length}, 1fr)`;

    for (const tab of list) {
      const btn = el('button', `cc-tab-btn${tab.id === current ? ' active' : ''}`, tab.label);
      btn.type = 'button';
      btn.dataset.tab = tab.id;
      btn.addEventListener('click', () => {
        if (activeEntity === 'horse') activeHorseTab = tab.id;
        else activeTravelerTab = tab.id;
        tabButtons.forEach((b, id) => b.classList.toggle('active', id === tab.id));
        controller.focusCreatorZone(tab.cameraFocus);
        activeCamPreset = tab.cameraFocus;
        camButtons.forEach((b, id) => b.classList.toggle('active', id === activeCamPreset));
        renderActiveTab();
      });
      tabsBar.appendChild(btn);
      tabButtons.set(tab.id, btn);
    }
  }

  function setEntity(nextEntity) {
    if (nextEntity === 'horse' && !horseRig) return;
    activeEntity = nextEntity;
    btnTravelerEntity.classList.toggle('active', activeEntity === 'traveler');
    btnHorseEntity.classList.toggle('active', activeEntity === 'horse');

    if (activeEntity === 'horse') {
      const tabObj = HORSE_TABS.find((t) => t.id === activeHorseTab) || HORSE_TABS[0];
      activeCamPreset = tabObj.cameraFocus;
      controller.setCreatorPreset(tabObj.cameraFocus);
    } else {
      const tabObj = TRAVELER_TABS.find((t) => t.id === activeTravelerTab) || TRAVELER_TABS[0];
      activeCamPreset = tabObj.cameraFocus;
      controller.setCreatorPreset(tabObj.cameraFocus);
    }

    renderCameraBar();
    renderTabsBar();
    renderActiveTab();
  }

  function setCamPreset(presetId) {
    activeCamPreset = presetId;
    camButtons.forEach((b, id) => b.classList.toggle('active', id === presetId));
    controller.setCreatorPreset(presetId);
  }

  function refreshHeroIdentity() {
    const cm = Math.round(traits.height * 100);
    const imp = formatHeightImperial(traits.height);
    heroNameLine.innerHTML = `<strong>${escapeHtml(traits.name)}</strong> <span class="cc-hero-meta">${imp} · ${cm} cm</span>`;
    heroWitness.textContent = describeCharacterAppearance(traits);

    if (horseRig) {
      const hh = formatHorseHands(horseTraits.height);
      heroHorseLine.innerHTML =
        `<span class="cc-hero-horse-badge">Mount: ${escapeHtml(horseTraits.name)} (${hh})</span> ` +
        `<span>${escapeHtml(describeHorseAppearance(horseTraits))}</span>`;
    }
  }

  function updateTraits(patch, rerenderTab = false) {
    traits = sanitizeCharacterTraits({ ...traits, ...patch });
    characterRig.applyTraits(traits);
    controller.syncCharacterMetrics();
    refreshHeroIdentity();
    if (rerenderTab) renderActiveTab();
  }

  function updateHorseTraits(patch, rerenderTab = false) {
    horseTraits = sanitizeHorseTraits({ ...horseTraits, ...patch });
    horseRig?.applyTraits(horseTraits);
    refreshHeroIdentity();
    if (rerenderTab) renderActiveTab();
  }

  // =========================================================================
  // Reusable Control Builders
  // =========================================================================

  function makeSection(title, rightAction = null) {
    const sec = el('section', 'cc-section');
    const head = el('div', 'cc-sec-head');
    head.appendChild(el('h3', 'cc-sec-title', title));
    if (rightAction) head.appendChild(rightAction);
    sec.appendChild(head);
    return sec;
  }

  function makeTabRandBtn(scope, isHorse = false) {
    const b = el('button', 'cc-mini-btn', 'Shuffle');
    b.type = 'button';
    b.addEventListener('click', () => {
      if (isHorse) updateHorseTraits(randomizeHorseTraits(scope, horseTraits), true);
      else updateTraits(randomizeCharacterTraits(scope, traits), true);
    });
    return b;
  }

  function makeChoiceGrid(options, currentVal, onSelect, cols = 3) {
    const grid = el('div', 'cc-choice-grid');
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    for (const opt of options) {
      const btn = el('button', `cc-choice-btn${opt.id === currentVal ? ' active' : ''}`, opt.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        grid.querySelectorAll('.cc-choice-btn').forEach((n) => n.classList.remove('active'));
        btn.classList.add('active');
        onSelect(opt.id);
      });
      grid.appendChild(btn);
    }
    return grid;
  }

  function makeSliderRow({ label, min, max, step, value, formatValue, onChange }) {
    const row = el('div', 'cc-slider-row');
    const top = el('div', 'cc-slider-top');
    const lbl = el('span', 'cc-slider-label', label);
    const valSpan = el('span', 'cc-slider-val', formatValue(value));
    top.append(lbl, valSpan);

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'cc-range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);

    input.addEventListener('input', () => {
      const v = Number(input.value);
      valSpan.textContent = formatValue(v);
      onChange(v);
    });

    row.append(top, input);
    return row;
  }

  function makeSwatchPalette(swatches, currentHex, onSelect) {
    const wrap = el('div', 'cc-swatch-wrap');
    const grid = el('div', 'cc-swatch-grid');

    const normalizedCur = currentHex.toLowerCase();
    for (const sw of swatches) {
      const btn = el('button', `cc-swatch${sw.hex.toLowerCase() === normalizedCur ? ' active' : ''}`);
      btn.type = 'button';
      btn.style.backgroundColor = sw.hex;
      btn.title = sw.label;
      btn.setAttribute('aria-label', sw.label);
      btn.addEventListener('click', () => {
        grid.querySelectorAll('.cc-swatch').forEach((s) => s.classList.remove('active'));
        btn.classList.add('active');
        customInput.value = sw.hex;
        onSelect(sw.hex);
      });
      grid.appendChild(btn);
    }

    const customLabel = el('label', 'cc-swatch cc-swatch-custom');
    customLabel.title = 'Custom color';
    const customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.value = currentHex;
    customInput.addEventListener('input', () => {
      grid.querySelectorAll('.cc-swatch').forEach((s) => s.classList.remove('active'));
      customLabel.classList.add('active');
      onSelect(customInput.value);
    });
    customLabel.append(customInput, el('span', 'cc-custom-plus', '+'));
    grid.appendChild(customLabel);

    wrap.appendChild(grid);
    return wrap;
  }

  function pctFormat(base = 1.0) {
    return (v) => `${Math.round((v / base) * 100)}%`;
  }

  // =========================================================================
  // Active Tab Router
  // =========================================================================

  function renderActiveTab() {
    contentArea.innerHTML = '';
    if (activeEntity === 'horse') {
      if (activeHorseTab === 'h_shape') renderHorseShapeTab();
      else if (activeHorseTab === 'h_coat') renderHorseCoatTab();
      else if (activeHorseTab === 'h_markings') renderHorseMarkingsTab();
      else if (activeHorseTab === 'h_mane') renderHorseManeTab();
      return;
    }

    if (activeTravelerTab === 'body') renderBodyTab();
    else if (activeTravelerTab === 'skin') renderSkinTab();
    else if (activeTravelerTab === 'face') renderFaceTab();
    else if (activeTravelerTab === 'eyes') renderEyesTab();
    else if (activeTravelerTab === 'hair') renderHairTab();
    else if (activeTravelerTab === 'beard') renderBeardTab();
  }

  // =========================================================================
  // Traveler Tabs
  // =========================================================================

  function renderBodyTab() {
    const secName = makeSection('Traveler Name', makeTabRandBtn('body'));
    const nameRow = el('div', 'cc-name-row');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'cc-text-input';
    nameInput.maxLength = 28;
    nameInput.value = traits.name;
    nameInput.placeholder = 'Enter frontier name...';
    nameInput.addEventListener('input', () => {
      traits.name = nameInput.value.trim() || 'Unnamed Traveler';
      refreshHeroIdentity();
    });
    const randNameBtn = el('button', 'cc-mini-btn', 'Random');
    randNameBtn.type = 'button';
    randNameBtn.addEventListener('click', () => {
      const nextName = generateFrontierName(traits.gender);
      nameInput.value = nextName;
      updateTraits({ name: nextName }, false);
    });
    nameRow.append(nameInput, randNameBtn);
    secName.appendChild(nameRow);
    contentArea.appendChild(secName);

    const secPresets = makeSection('Quick Archetypes');
    const presetGrid = el('div', 'cc-choice-grid');
    presetGrid.style.gridTemplateColumns = 'repeat(2, 1fr)';
    for (const p of CHARACTER_PRESETS) {
      const btn = el('button', 'cc-choice-btn cc-preset-btn', p.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        updateTraits({ ...p.traits, outfit: { ...STARTER_OUTFIT } }, true);
      });
      presetGrid.appendChild(btn);
    }
    secPresets.appendChild(presetGrid);
    contentArea.appendChild(secPresets);

    const secGender = makeSection('Body Frame & Gender');
    secGender.appendChild(makeChoiceGrid(GENDER_OPTIONS, traits.gender, (id) => updateTraits({ gender: id }, false), 3));
    contentArea.appendChild(secGender);

    const secHeight = makeSection('Stature & Height');
    secHeight.appendChild(
      makeSliderRow({
        label: 'Height',
        min: 1.50, max: 2.05, step: 0.01,
        value: traits.height,
        formatValue: (v) => `${formatHeightImperial(v)} · ${Math.round(v * 100)} cm`,
        onChange: (v) => updateTraits({ height: v }, false)
      })
    );
    const heightMarks = el('div', 'cc-height-marks');
    heightMarks.innerHTML = '<span>4\'11" (Short)</span><span>5\'10" (Avg)</span><span>6\'9" (Towering)</span>';
    secHeight.appendChild(heightMarks);
    contentArea.appendChild(secHeight);

    const secBuild = makeSection('Physique & Build');
    secBuild.appendChild(
      makeChoiceGrid(BUILD_PRESETS, traits.buildPreset, (id) => {
        const bp = BUILD_PRESETS.find((b) => b.id === id);
        if (!bp) return;
        updateTraits({
          buildPreset: bp.id,
          shoulderWidth: bp.shoulderWidth,
          torsoMass: bp.torsoMass,
          hipWidth: bp.hipWidth,
          limbThickness: bp.limbThickness
        }, true);
      }, 4)
    );

    const slidersWrap = el('div', 'cc-sliders-stack');
    slidersWrap.append(
      makeSliderRow({ label: 'Shoulder Width', min: 0.78, max: 1.28, step: 0.01, value: traits.shoulderWidth, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ shoulderWidth: v }, false) }),
      makeSliderRow({ label: 'Torso Mass', min: 0.75, max: 1.35, step: 0.01, value: traits.torsoMass, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ torsoMass: v }, false) }),
      makeSliderRow({ label: 'Hip Width', min: 0.80, max: 1.28, step: 0.01, value: traits.hipWidth, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ hipWidth: v }, false) }),
      makeSliderRow({ label: 'Arm & Leg Build', min: 0.78, max: 1.30, step: 0.01, value: traits.limbThickness, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ limbThickness: v }, false) }),
      makeSliderRow({ label: 'Head Proportion', min: 0.88, max: 1.14, step: 0.01, value: traits.headScale, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ headScale: v }, false) })
    );
    secBuild.appendChild(slidersWrap);
    contentArea.appendChild(secBuild);

    const secPosture = makeSection('Posture & Bearing');
    secPosture.appendChild(makeChoiceGrid(POSTURE_OPTIONS, traits.posture, (id) => updateTraits({ posture: id }, false), 2));
    contentArea.appendChild(secPosture);

    const attireNote = el('div', 'cc-attire-note');
    attireNote.innerHTML =
      `<strong>Starter Attire:</strong> ${STARTER_OUTFIT.label}<br />` +
      `<span>Clothing, hats, and frontier gear will be purchased from outfitters in town.</span>`;
    contentArea.appendChild(attireNote);
  }

  function renderSkinTab() {
    const secTone = makeSection('Skin Tone', makeTabRandBtn('skin'));
    secTone.appendChild(makeSwatchPalette(SKIN_TONES, traits.skinTone, (hex) => updateTraits({ skinTone: hex }, false)));
    contentArea.appendChild(secTone);

    const secWeather = makeSection('Complexion & Weathering');
    secWeather.appendChild(
      makeSliderRow({
        label: 'Sun-Weathered / Age Lines',
        min: 0, max: 1, step: 0.02,
        value: traits.weathered,
        formatValue: (v) => `${Math.round(v * 100)}%`,
        onChange: (v) => updateTraits({ weathered: v }, false)
      })
    );
    secWeather.append(
      el('div', 'cc-sub-label', 'Freckles'),
      makeChoiceGrid(FRECKLE_OPTIONS, traits.freckles, (id) => updateTraits({ freckles: id }, false), 3)
    );
    contentArea.appendChild(secWeather);

    const secScars = makeSection('Scars');
    secScars.appendChild(makeChoiceGrid(SCAR_OPTIONS, traits.scar, (id) => updateTraits({ scar: id }, false), 2));
    contentArea.appendChild(secScars);

    const secMarks = makeSection('Face Markings & Dust');
    secMarks.appendChild(makeChoiceGrid(FACE_MARK_OPTIONS, traits.faceMark, (id) => updateTraits({ faceMark: id }, false), 2));
    contentArea.appendChild(secMarks);
  }

  function renderFaceTab() {
    const secShape = makeSection('Face Shape', makeTabRandBtn('face'));
    secShape.appendChild(
      makeChoiceGrid(FACE_SHAPES, traits.faceShape, (id) => {
        const fs = FACE_SHAPES.find((f) => f.id === id);
        if (!fs) return;
        updateTraits({ faceShape: fs.id, jawWidth: fs.jaw, chinLength: fs.chin, cheekbones: fs.cheek }, true);
      }, 3)
    );
    const skullStack = el('div', 'cc-sliders-stack');
    skullStack.append(
      makeSliderRow({ label: 'Jaw Width', min: 0.78, max: 1.24, step: 0.01, value: traits.jawWidth, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ jawWidth: v }, false) }),
      makeSliderRow({ label: 'Chin Length', min: 0.75, max: 1.28, step: 0.01, value: traits.chinLength, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ chinLength: v }, false) }),
      makeSliderRow({ label: 'Cheekbones', min: 0.75, max: 1.30, step: 0.01, value: traits.cheekbones, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ cheekbones: v }, false) }),
      makeSliderRow({ label: 'Brow Ridge', min: 0.70, max: 1.35, step: 0.01, value: traits.browRidge, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ browRidge: v }, false) })
    );
    secShape.appendChild(skullStack);
    contentArea.appendChild(secShape);

    const secNose = makeSection('Nose');
    secNose.appendChild(makeChoiceGrid(NOSE_STYLES, traits.noseStyle, (id) => updateTraits({ noseStyle: id }, false), 3));
    secNose.appendChild(makeSliderRow({ label: 'Nose Size', min: 0.75, max: 1.30, step: 0.01, value: traits.noseSize, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ noseSize: v }, false) }));
    contentArea.appendChild(secNose);

    const secMouth = makeSection('Mouth, Ears & Demeanor');
    const mouthStack = el('div', 'cc-sliders-stack');
    mouthStack.append(
      makeSliderRow({ label: 'Lip Fullness', min: 0.70, max: 1.35, step: 0.01, value: traits.lipFullness, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ lipFullness: v }, false) }),
      makeSliderRow({ label: 'Mouth Width', min: 0.80, max: 1.25, step: 0.01, value: traits.mouthWidth, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ mouthWidth: v }, false) }),
      makeSliderRow({ label: 'Ear Size', min: 0.75, max: 1.35, step: 0.01, value: traits.earSize, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ earSize: v }, false) })
    );
    secMouth.append(
      mouthStack,
      el('div', 'cc-sub-label', 'Resting Expression'),
      makeChoiceGrid(EXPRESSION_OPTIONS, traits.expression, (id) => updateTraits({ expression: id }, false), 3)
    );
    contentArea.appendChild(secMouth);
  }

  function renderEyesTab() {
    const secColor = makeSection(traits.heterochromia ? 'Left Eye Color' : 'Eye Color', makeTabRandBtn('eyes'));
    secColor.appendChild(makeSwatchPalette(EYE_COLORS, traits.eyeColor, (hex) => updateTraits({ eyeColor: hex }, false)));

    const heteroRow = el('label', 'cc-toggle-row');
    const heteroCb = document.createElement('input');
    heteroCb.type = 'checkbox';
    heteroCb.checked = traits.heterochromia;
    heteroCb.addEventListener('change', () => {
      updateTraits({
        heterochromia: heteroCb.checked,
        rightEyeColor: heteroCb.checked && traits.rightEyeColor === traits.eyeColor ? '#9c5d22' : traits.rightEyeColor
      }, true);
    });
    heteroRow.append(heteroCb, el('span', '', 'Heterochromia (Different Right Eye Color)'));
    secColor.appendChild(heteroRow);

    if (traits.heterochromia) {
      secColor.appendChild(el('div', 'cc-sub-label', 'Right Eye Color'));
      secColor.appendChild(makeSwatchPalette(EYE_COLORS, traits.rightEyeColor, (hex) => updateTraits({ rightEyeColor: hex }, false)));
    }
    contentArea.appendChild(secColor);

    const secShape = makeSection('Eye Shape & Proportions');
    secShape.appendChild(makeChoiceGrid(EYE_SHAPES, traits.eyeShape, (id) => updateTraits({ eyeShape: id }, false), 3));
    const eyeStack = el('div', 'cc-sliders-stack');
    eyeStack.append(
      makeSliderRow({ label: 'Eye Size', min: 0.80, max: 1.25, step: 0.01, value: traits.eyeSize, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ eyeSize: v }, false) }),
      makeSliderRow({ label: 'Eye Spacing', min: 0.85, max: 1.18, step: 0.01, value: traits.eyeSpacing, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ eyeSpacing: v }, false) })
    );
    secShape.appendChild(eyeStack);
    contentArea.appendChild(secShape);

    const secBrows = makeSection('Eyebrows & Lashes');
    secBrows.appendChild(makeChoiceGrid(EYEBROW_STYLES, traits.eyebrowStyle, (id) => updateTraits({ eyebrowStyle: id }, false), 3));
    secBrows.appendChild(makeSliderRow({ label: 'Eyebrow Thickness', min: 0.65, max: 1.45, step: 0.02, value: traits.eyebrowThickness, formatValue: pctFormat(1.0), onChange: (v) => updateTraits({ eyebrowThickness: v }, false) }));
    secBrows.append(
      el('div', 'cc-sub-label', 'Eyelashes'),
      makeChoiceGrid(EYELASH_OPTIONS, traits.eyelashes, (id) => updateTraits({ eyelashes: id }, false), 3)
    );
    contentArea.appendChild(secBrows);
  }

  function renderHairTab() {
    const secStyle = makeSection('Hairstyle (18 Styles · Spring Physics)', makeTabRandBtn('hair'));
    secStyle.appendChild(makeChoiceGrid(HAIR_STYLES, traits.hairStyle, (id) => updateTraits({ hairStyle: id }, false), 3));
    contentArea.appendChild(secStyle);

    const secColor = makeSection('Hair Color & Graying');
    secColor.appendChild(makeSwatchPalette(HAIR_COLORS, traits.hairColor, (hex) => updateTraits({ hairColor: hex }, false)));
    secColor.appendChild(makeSliderRow({ label: 'Silver / Graying', min: 0, max: 1, step: 0.02, value: traits.hairGraying, formatValue: (v) => `${Math.round(v * 100)}%`, onChange: (v) => updateTraits({ hairGraying: v }, false) }));
    contentArea.appendChild(secColor);
  }

  function renderBeardTab() {
    const secStyle = makeSection('Facial Hair (14 Styles)', makeTabRandBtn('beard'));
    secStyle.appendChild(makeChoiceGrid(BEARD_STYLES, traits.beardStyle, (id) => updateTraits({ beardStyle: id }, false), 2));
    contentArea.appendChild(secStyle);

    const secColor = makeSection('Beard Color');
    const matchRow = el('label', 'cc-toggle-row');
    const matchCb = document.createElement('input');
    matchCb.type = 'checkbox';
    matchCb.checked = traits.beardColorMatch;
    matchCb.addEventListener('change', () => {
      updateTraits({
        beardColorMatch: matchCb.checked,
        beardColor: matchCb.checked ? traits.hairColor : traits.beardColor
      }, true);
    });
    matchRow.append(matchCb, el('span', '', 'Match Hair Color'));
    secColor.appendChild(matchRow);

    if (!traits.beardColorMatch) {
      secColor.appendChild(makeSwatchPalette(HAIR_COLORS, traits.beardColor, (hex) => updateTraits({ beardColor: hex, beardColorMatch: false }, false)));
    }
    contentArea.appendChild(secColor);
  }

  // =========================================================================
  // Starting Horse Customization Tabs (Purely Cosmetic — Fair Balanced Speed!)
  // =========================================================================

  function renderHorseShapeTab() {
    const secName = makeSection('Horse Name', makeTabRandBtn('shape', true));
    const nameRow = el('div', 'cc-name-row');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'cc-text-input';
    nameInput.maxLength = 24;
    nameInput.value = horseTraits.name;
    nameInput.placeholder = 'Name your horse...';
    nameInput.addEventListener('input', () => {
      horseTraits.name = nameInput.value.trim() || 'Frontier Horse';
      horseRig.traits.name = horseTraits.name;
      refreshHeroIdentity();
    });
    const randNameBtn = el('button', 'cc-mini-btn', 'Random');
    randNameBtn.type = 'button';
    randNameBtn.addEventListener('click', () => {
      const nextName = generateHorseName();
      nameInput.value = nextName;
      updateHorseTraits({ name: nextName }, false);
    });
    nameRow.append(nameInput, randNameBtn);
    secName.appendChild(nameRow);
    contentArea.appendChild(secName);

    const secPresets = makeSection('Quick Horse Presets');
    const presetGrid = el('div', 'cc-choice-grid');
    presetGrid.style.gridTemplateColumns = 'repeat(2, 1fr)';
    for (const p of HORSE_PRESETS) {
      const btn = el('button', 'cc-choice-btn cc-preset-btn', p.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const bStats = getBreedStats(p.traits.buildPreset, { randomize: false });
        updateHorseTraits({
          ...p.traits,
          speedMult: bStats.speedMult,
          maxStamina: bStats.maxStamina,
          isOwned: true,
          ownerId: 'player',
          tack: { ...STARTER_TACK }
        }, true);
      });
      presetGrid.appendChild(btn);
    }
    secPresets.appendChild(presetGrid);
    contentArea.appendChild(secPresets);

    const curBreed = getBreedStats(horseTraits.buildPreset, { randomize: false });
    const secBreed = makeSection('Breed (Base Speed & Stamina)');
    secBreed.appendChild(
      makeChoiceGrid(HORSE_BUILD_PRESETS, horseTraits.buildPreset, (id) => {
        const bp = HORSE_BUILD_PRESETS.find((b) => b.id === id);
        if (!bp) return;
        const bStats = getBreedStats(bp.id, { randomize: false });
        updateHorseTraits({
          buildPreset: bp.id,
          height: bp.height,
          musculature: bp.musculature,
          neckArch: bp.neckArch,
          legFeathering: bp.legFeathering,
          headProfile: bp.headProfile,
          speedMult: bStats.speedMult,
          maxStamina: bStats.maxStamina
        }, true);
      }, 2)
    );
    const breedStatBox = el('div', 'cc-sub-label');
    breedStatBox.style.cssText =
      'margin-top:8px;padding:7px 10px;border-radius:6px;background:rgba(240,198,116,0.1);border:1px solid rgba(240,198,116,0.3);color:#f3e4c5;font-size:12px;';
    breedStatBox.textContent =
      `${curBreed.breedLabel} (${curBreed.roleTag}) · Speed ${Math.round(curBreed.speedMult * 100)}% · Stamina ${curBreed.maxStamina}`;
    secBreed.appendChild(breedStatBox);

    const shapeSliders = el('div', 'cc-sliders-stack');
    shapeSliders.append(
      makeSliderRow({
        label: 'Withers Height',
        min: 1.42, max: 1.74, step: 0.01,
        value: horseTraits.height,
        formatValue: (v) => `${formatHorseHands(v)} · ${Math.round(v * 100)} cm`,
        onChange: (v) => updateHorseTraits({ height: v }, false)
      }),
      makeSliderRow({
        label: 'Musculature & Bulk',
        min: 0.82, max: 1.24, step: 0.01,
        value: horseTraits.musculature,
        formatValue: pctFormat(1.0),
        onChange: (v) => updateHorseTraits({ musculature: v }, false)
      }),
      makeSliderRow({
        label: 'Neck Crest & Arch',
        min: 0.78, max: 1.25, step: 0.01,
        value: horseTraits.neckArch,
        formatValue: pctFormat(1.0),
        onChange: (v) => updateHorseTraits({ neckArch: v }, false)
      })
    );
    secBreed.appendChild(shapeSliders);

    secBreed.append(
      el('div', 'cc-sub-label', 'Head Profile'),
      makeChoiceGrid(HORSE_HEAD_PROFILES, horseTraits.headProfile, (id) => updateHorseTraits({ headProfile: id }, false), 3),
      el('div', 'cc-sub-label', 'Leg Feathering'),
      makeChoiceGrid(HORSE_FEATHERING_OPTIONS, horseTraits.legFeathering, (id) => updateHorseTraits({ legFeathering: id }, false), 3)
    );
    contentArea.appendChild(secBreed);

    const fairNote = el('div', 'cc-attire-note');
    fairNote.innerHTML =
      `<strong>Balanced Frontier Mount · Cosmetic Customization</strong><br />` +
      `<span>All starting horses share identical speed, stamina &amp; jump height. Upgraded saddles and tack will be available at liveries.</span>`;
    contentArea.appendChild(fairNote);
  }

  function renderHorseCoatTab() {
    const secBase = makeSection('Base Coat Color', makeTabRandBtn('coat', true));
    secBase.appendChild(makeSwatchPalette(HORSE_COAT_COLORS, horseTraits.coatColor, (hex) => updateHorseTraits({ coatColor: hex }, false)));
    contentArea.appendChild(secBase);

    const secPattern = makeSection('Coat Pattern (9 Patterns)');
    secPattern.appendChild(makeChoiceGrid(HORSE_PATTERNS, horseTraits.pattern, (id) => updateHorseTraits({ pattern: id }, true), 3));
    contentArea.appendChild(secPattern);

    if (horseTraits.pattern !== 'solid') {
      const secPatColor = makeSection('Pattern / Marking Color');
      secPatColor.appendChild(makeSwatchPalette(HORSE_PATTERN_COLORS, horseTraits.patternColor, (hex) => updateHorseTraits({ patternColor: hex }, false)));
      contentArea.appendChild(secPatColor);
    }
  }

  function renderHorseMarkingsTab() {
    const secFace = makeSection('Face Marking', makeTabRandBtn('markings', true));
    secFace.appendChild(makeChoiceGrid(HORSE_FACE_MARKINGS, horseTraits.faceMarking, (id) => updateHorseTraits({ faceMarking: id }, false), 2));
    contentArea.appendChild(secFace);

    const secLegs = makeSection('Leg Markings');
    secLegs.appendChild(makeChoiceGrid(HORSE_LEG_MARKINGS, horseTraits.legMarkings, (id) => {
      updateHorseTraits({ legMarkings: id }, false);
      if (activeCamPreset === 'horse_head') setCamPreset('horse_side');
    }, 2));
    contentArea.appendChild(secLegs);

    const secHoof = makeSection('Hoof Color');
    secHoof.appendChild(makeChoiceGrid(HORSE_HOOF_COLORS, horseTraits.hoofColor, (id) => updateHorseTraits({ hoofColor: id }, false), 2));
    contentArea.appendChild(secHoof);
  }

  function renderHorseManeTab() {
    const secMane = makeSection('Mane Style', makeTabRandBtn('mane', true));
    secMane.appendChild(makeChoiceGrid(HORSE_MANE_STYLES, horseTraits.maneStyle, (id) => updateHorseTraits({ maneStyle: id }, false), 2));
    contentArea.appendChild(secMane);

    const secTail = makeSection('Tail Style (Spring Physics)');
    secTail.appendChild(makeChoiceGrid(HORSE_TAIL_STYLES, horseTraits.tailStyle, (id) => updateHorseTraits({ tailStyle: id }, false), 2));
    contentArea.appendChild(secTail);

    const secManeCol = makeSection('Mane & Tail Color');
    secManeCol.appendChild(makeSwatchPalette(HORSE_MANE_COLORS, horseTraits.maneColor, (hex) => updateHorseTraits({ maneColor: hex }, false)));
    contentArea.appendChild(secManeCol);

    const secEyes = makeSection('Eye Color');
    secEyes.appendChild(makeChoiceGrid(HORSE_EYE_COLORS, horseTraits.eyeColor, (id) => {
      updateHorseTraits({ eyeColor: id }, false);
      setCamPreset('horse_head');
    }, 2));
    contentArea.appendChild(secEyes);
  }

  // =========================================================================
  // Open / Close Lifecycle (Initial Creation Only — Pauses Day/Night Cycle)
  // =========================================================================

  let lockedAfterStart = false;

  function open() {
    if (lockedAfterStart) return;
    isOpen = true;
    if (lighting) lighting.paused = true;
    traits = sanitizeCharacterTraits(characterRig.traits);
    if (horseRig) horseTraits = sanitizeHorseTraits(horseRig.traits);
    selectedStartView = controller.gameplayViewMode || 'third_person';
    btnFirst.classList.toggle('active', selectedStartView === 'first_person');
    btnThird.classList.toggle('active', selectedStartView === 'third_person');
    hitboxBtn.classList.toggle('active', controller.hitboxDebug);
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('creator-active');
    controller.enterCreator();
    activeEntity = 'traveler';
    activeCamPreset = 'full';
    btnTravelerEntity.classList.toggle('active', true);
    btnHorseEntity.classList.toggle('active', false);
    renderCameraBar();
    renderTabsBar();
    refreshHeroIdentity();
    renderActiveTab();
  }

  function finishCreation() {
    if (!isOpen) return;
    isOpen = false;
    lockedAfterStart = true;
    if (lighting) lighting.paused = false;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('creator-active');
    controller.enterGameplay(selectedStartView);
    controller.requestPointerLock();
    onDone?.({
      traits: sanitizeCharacterTraits(traits),
      horseTraits: sanitizeHorseTraits(horseTraits),
      viewMode: selectedStartView
    });
  }

  function dismissForResume() {
    if (!isOpen) return;
    isOpen = false;
    lockedAfterStart = true;
    if (lighting) lighting.paused = false;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('creator-active');
  }

  // Pause time of day during initial character & horse customization
  if (lighting) lighting.paused = true;
  document.body.classList.add('creator-active');
  root.classList.remove('hidden');
  root.setAttribute('aria-hidden', 'false');
  renderCameraBar();
  renderTabsBar();
  refreshHeroIdentity();
  renderActiveTab();

  return {
    open,
    finishCreation,
    dismissForResume,
    isOpen: () => isOpen,
    getTraits: () => sanitizeCharacterTraits(traits),
    getHorseTraits: () => sanitizeHorseTraits(horseTraits)
  };
}
