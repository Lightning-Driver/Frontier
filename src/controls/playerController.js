import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getTerrainHeight } from '../world/terrain.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { HORSE_STANDARD_STATS, getHorseGaitByIndex } from '../character/horseSchema.js';
import { DynamicRopeMesh } from '../vehicles/wagonRig.js';

const MAX_MOUNT_LOOK_YAW = 2.22; // ~127 degrees each side so you can look/aim sideways & glance back!

function shortestAngleDelta(from, to) {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const CREATOR_PRESETS = {
  // Traveler camera views
  full:        { subject: 'traveler', distance: 2.52, heightFrac: 0.51, orbitYaw: 0.16,  orbitPitch: 0.04 },
  upper:       { subject: 'traveler', distance: 1.18, heightFrac: 0.77, orbitYaw: 0.15,  orbitPitch: 0.03 },
  face:        { subject: 'traveler', distance: 0.56, heightFrac: 0.915, orbitYaw: 0.12, orbitPitch: 0.02 },
  profile:     { subject: 'traveler', distance: 0.60, heightFrac: 0.91, orbitYaw: 1.38,  orbitPitch: 0.02 },
  back:        { subject: 'traveler', distance: 1.78, heightFrac: 0.68, orbitYaw: Math.PI, orbitPitch: 0.06 },
  // Horse & Pair camera views
  horse_side:  { subject: 'horse',    distance: 3.10, heightFrac: 0.68, orbitYaw: 1.28,  orbitPitch: 0.06 },
  horse_head:  { subject: 'horse',    distance: 1.38, heightFrac: 1.04, orbitYaw: 0.58,  orbitPitch: 0.04 },
  horse_rear:  { subject: 'horse',    distance: 2.85, heightFrac: 0.72, orbitYaw: 2.45,  orbitPitch: 0.08 },
  horse_front: { subject: 'horse',    distance: 2.65, heightFrac: 0.76, orbitYaw: 0.12,  orbitPitch: 0.05 },
  pair:        { subject: 'pair',     distance: 3.85, heightFrac: 0.58, orbitYaw: 0.14,  orbitPitch: 0.05 },
  // Indoor Outfitter Shop fitting-room camera views
  shop_full:   { subject: 'traveler', distance: 2.24, heightFrac: 0.50, orbitYaw: 0.14,  orbitPitch: 0.04 },
  shop_head:   { subject: 'traveler', distance: 0.72, heightFrac: 0.89, orbitYaw: 0.14,  orbitPitch: 0.03 },
  shop_upper:  { subject: 'traveler', distance: 1.24, heightFrac: 0.71, orbitYaw: 0.16,  orbitPitch: 0.03 },
  shop_lower:  { subject: 'traveler', distance: 1.54, heightFrac: 0.30, orbitYaw: 0.18,  orbitPitch: 0.06 },
  shop_back:   { subject: 'traveler', distance: 2.02, heightFrac: 0.52, orbitYaw: Math.PI - 0.18, orbitPitch: 0.05 }
};

export class PlayerController {
  constructor(
    camera,
    domElement,
    colliders = [],
    walkableSurfaces = [],
    ladders = [],
    { dynamicColliderFn = null, onTeleport = null, characterRig = null, horseRig = null, wagonManager = null, interactables = [], startInCreator = true } = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.colliders = colliders;
    this.walkableSurfaces = walkableSurfaces;
    this.ladders = ladders;
    this.dynamicColliderFn = dynamicColliderFn;
    this.onTeleport = onTeleport;
    this.characterRig = characterRig;
    this.horseRig = horseRig;
    this.wagonManager = wagonManager;
    this.npcHydrator = null;
    this.interactables = interactables;
    this._dynamicBuffer = [];

    // 2D spatial hash grids for O(1) static collider & walkable-surface queries (incrementally synced as towns stream in)
    this._gridCellSize = 16;
    this._colliderGrid = new Map();
    this._surfaceGrid = new Map();
    this._indexedColliderCount = 0;
    this._indexedSurfaceCount = 0;

    // Character physical metrics (dynamically synced from characterRig height!)
    this.eyeHeight = characterRig ? characterRig.getEyeHeight() : 1.66;
    this.characterHeight = characterRig ? characterRig.getHeight() : 1.78;
    this.playerRadius = 0.34;
    this.stepUpHeight = 0.68;
    this.walkSpeed = 4.6;
    this.sprintSpeed = 8.2;
    this.gravity = 22.0;
    this.jumpSpeed = 7.4;
    this.grounded = true;

    // Start in Port Merrick (Eastern Industrial Port City)
    const sp = WORLD_CONFIG.settlements.portMerrick.spawn;
    const initGroundY = getTerrainHeight(sp.x, sp.z);
    this.position = new THREE.Vector3(sp.x, initGroundY + this.eyeHeight, sp.z);
    this.velocity = new THREE.Vector3();
    this.yaw = sp.yaw; // PI/2 -> Looking West down Main Cobblestone Ave
    this.pitch = -0.04;

    // Character body facing yaw (+Z local forward -> +sin(bodyYaw), +cos(bodyYaw))
    this.bodyYaw = startInCreator ? Math.PI * 0.5 + 0.14 : this.yaw + Math.PI;
    this._lastHorizontalSpeed = 0;
    this._bodyTurnVel = 0;
    this._isSprinting = false;
    this._onLadder = false;

    // Starting Horse state (stands cleanly beside the player on Port Merrick cobblestones!)
    this.horsePosition = new THREE.Vector3(sp.x - 1.55, initGroundY, sp.z - 1.85);
    this.horseYaw = Math.PI * 0.34;
    this.isMounted = false;
    this.isLeadingHorse = false;
    this.horseCalling = false;
    this.horseFollowCaravan = false;
    this.getCaravanToFollow = null; // Bound from main.js -> returns active or nearest caravan group
    this.onHorseFollowToast = null;
    this._horseSpeed = 0;
    this._horseTurnVel = 0;
    this._horseVelY = 0;
    this._horseGrounded = true;
    this._horseGaitPhase = 0;
    this.horseMaxStamina = horseRig?.traits?.maxStamina || 100;
    this.horseStamina = this.horseMaxStamina;
    this._horseExhausted = false;

    // 5-Gait Cruise Control (-1 Reverse, 0 Standstill, 1 Walk, 2 Trot, 3 Canter, 4 Gallop)
    this.gaitCruiseIndex = 0;
    this._lookYawOffset = 0;

    // Horse-Wagon Hitching, Town Hitching Posts & Seating state
    this.horseRef = { rig: horseRig };
    this.horseHitchedToWagon = null;
    this.horseHitchSlot = -1;
    this.horseHitchedToPost = null;
    this._horseIdleSec = 0;
    this._horseGrazingAmt = 0;
    this.activeWagon = null;
    this.wagonSeat = null; // 'driver' | 'passenger' | null

    // Dynamic 3D leather lead rope (visible while leading horse on foot)
    this.leadRope = new DynamicRopeMesh({ radius: 0.013, segments: 10, color: 0x6b4423, sag: 0.24 });
    this.leadRope.mesh.visible = false;
    this._tmpVecE = new THREE.Vector3();
    this._tmpVecF = new THREE.Vector3();

    // Camera Mode state: 'creator' | 'transition' | 'first_person' | 'third_person'
    this.cameraMode = startInCreator ? 'creator' : 'third_person';
    this.gameplayViewMode = 'third_person';

    // Creator Orbit Camera state (supports 'traveler' | 'horse' | 'pair' subjects!)
    this._creatorSubject = 'traveler';
    this._creatorTarget = { ...CREATOR_PRESETS.full };
    this._creatorCurrent = { ...CREATOR_PRESETS.full };
    this._creatorTargetWorld = new THREE.Vector3(sp.x, initGroundY + this.characterHeight * 0.51, sp.z);
    this._creatorCurrentWorld = this._creatorTargetWorld.clone();
    this._creatorDragging = false;
    this._creatorLastX = 0;
    this._creatorLastY = 0;
    this._creatorDrawerWidth = 408;

    // 3rd-Person Chase Camera state
    this.thirdPersonDistance = 3.25;
    this._currentThirdPersonDist = 3.25;
    this._thirdPersonShoulderX = 0.34;

    // Smooth camera transitions
    this._transition = null;

    // Developer Fly Mode & Hitbox Debug state
    this.devMode = false;
    this.flySpeed = 18.0;
    this.hitboxDebug = false;
    this.mouseSensitivity = 1.0;
    this._devKeyUnlocked = typeof window !== 'undefined' && window.location.search.includes('dev=1');

    this.keys = new Set();
    this.isLocked = false;
    this.gameplayEngaged = !startInCreator;
    this._dragLooking = false;
    this._dragLookLastX = 0;
    this._dragLookLastY = 0;

    // Reusable scratch objects (zero per-frame GC churn)
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
    this._tmpVecC = new THREE.Vector3();
    this._tmpVecD = new THREE.Vector3();
    this._tmpQuatA = new THREE.Quaternion();
    this._tmpQuatB = new THREE.Quaternion();
    this._tmpEyePos = new THREE.Vector3();
    this._tmpEyeQuat = new THREE.Quaternion();
    this._tmpMat4 = new THREE.Matrix4();

    // Timed & Continuous Procedural Action Animation State
    this.activeAction = null;
    this.continuousAction = null;
    this._mountAnim = null; // { kind: 'mount'|'dismount', fromX, fromY, fromZ, fromYaw, toX, toY, toZ, horseHeightScale }
    this._fpEyePosBlend = 0;
    this._fpEyeGazeBlend = 0;
    this.getShiverFactor = null;

    // Outfitter Shop fitting-room state
    this._activeShop = null;
    this._shopReturnState = null;
    this._shopPreviewMounted = false;
    this._shopGaitPhase = 0;

    // Callbacks
    this.onModeChange = null;
    this.onFlySpeedChange = null;
    this.onLockChange = null;
    this.onCameraModeChange = null;
    this.onOpenCreator = null;
    this.onOpenShop = null;
    this.onOpenProvisions = null;
    this.onOpenBarber = null;
    this.onOpenWantedBoard = null;
    this.queryStealableAsset = null;
    this.onStealAsset = null;
    this.onDroverWhoop = null;
    this.onToggleLasso = null;
    this.onYankLasso = null;
    this.onToggleCrewBar = null;
    this.onTryWildHorseTame = null;
    this.onBreakInSpace = null;
    this.isBreakInActive = null;
    this.onInteractNpc = null;
    this.onHitboxDebugChange = null;
    this.onFallImpact = null;
    this.getExtraInteractionPrompt = null;
    this.isGameplayBlocked = null;
    this.getStaminaRatio = null;
    this.hasLimp = null;
    this.getLegImpairment = null;
    this.isWeaponArmed = null;
    this.isWeaponAiming = null;

    this._bindEvents();
    this._syncRigTransforms();
    this._syncCamera(1.0);
  }

  setCharacterRig(rig) {
    this.characterRig = rig;
    this.syncCharacterMetrics();
  }

  setHorseRig(rig) {
    this.horseRig = rig;
    this.horseRef.rig = rig;
    this._syncRigTransforms();
  }

  setNpcHydrator(hydrator) {
    this.npcHydrator = hydrator;
    this.npcHydrator?.setHitboxDebug(this.hitboxDebug);
  }

  getLeadRopeMesh() {
    return this.leadRope.mesh;
  }

  _clampMountedLookYaw() {
    if (!this.isMounted && !this.activeWagon) return;
    const baseForwardCamYaw = (this.activeWagon ? this.activeWagon.yaw : this.horseYaw) + Math.PI;
    const rel = shortestAngleDelta(baseForwardCamYaw, this.yaw);
    const clamped = THREE.MathUtils.clamp(rel, -MAX_MOUNT_LOOK_YAW, MAX_MOUNT_LOOK_YAW);
    this.yaw = baseForwardCamYaw + clamped;
    this._lookYawOffset = clamped;
  }

  syncCharacterMetrics() {
    if (!this.characterRig) return;
    const oldFeetY = this.position.y - this.eyeHeight;
    this.eyeHeight = this.characterRig.getEyeHeight();
    this.characterHeight = this.characterRig.getHeight();
    if (!this.devMode && !this.isMounted) {
      this.position.y = oldFeetY + this.eyeHeight;
    }
    this._syncRigTransforms();
  }

  setHitboxDebug(enabled) {
    this.hitboxDebug = Boolean(enabled);
    this.characterRig?.setHitboxDebugVisible(this.hitboxDebug);
    this.horseRig?.setHitboxDebugVisible(this.hitboxDebug);
    this.npcHydrator?.setHitboxDebug(this.hitboxDebug);
    this.onHitboxDebugChange?.(this.hitboxDebug);
  }

  toggleHitboxDebug() {
    this.setHitboxDebug(!this.hitboxDebug);
  }

  snapToGround() {
    const curFeetY = this.position.y - this.eyeHeight;
    const supportY = this._getSupportHeight(this.position.x, this.position.z, curFeetY + 0.45);
    this.position.y = supportY + this.eyeHeight;
    this.velocity.y = 0;
    this.grounded = true;

    const horseSupportY = this._getSupportHeight(this.horsePosition.x, this.horsePosition.z, this.horsePosition.y + 0.45);
    this.horsePosition.y = horseSupportY;
    this._horseVelY = 0;
    this._horseGrounded = true;

    this._syncRigTransforms();
    this._computeCreatorAnchor(this._creatorTargetWorld);
    this._creatorCurrentWorld.copy(this._creatorTargetWorld);
    this._syncCamera(1.0);
  }

  setCreatorDrawerWidth(px) {
    this._creatorDrawerWidth = px;
  }

  handleResize() {
    if (this.isInPortraitMode()) {
      this._applyCreatorViewOffset(1.0);
    } else if (this.cameraMode !== 'transition') {
      this.camera.clearViewOffset();
    }
  }

  isInCreator() {
    return this.cameraMode === 'creator';
  }

  isInShop() {
    return this.cameraMode === 'shop';
  }

  isInPortraitMode() {
    return this.cameraMode === 'creator' || this.cameraMode === 'shop';
  }

  isTransitioning() {
    return this.cameraMode === 'transition';
  }

  setShopPreviewMounted(enabled) {
    this._shopPreviewMounted = Boolean(enabled);
  }

  getShopPreviewMounted() {
    return this._shopPreviewMounted;
  }

  enterShop(shopInteractable) {
    if (!shopInteractable) return;
    if (this.devMode) this.setDevMode(false);
    if (this.isMounted) this.dismountHorse({ instant: true });
    if (this.activeWagon) this.exitWagon();
    if (this.isLeadingHorse) this.stopLeadingHorse();
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
    this.keys.clear();
    this.velocity.set(0, 0, 0);
    this.gameplayEngaged = false;
    this._dragLooking = false;
    this.horseCalling = false;
    this._transition = null;

    this._activeShop = shopInteractable;
    this._shopPreviewMounted = false;
    this._shopReturnState = {
      position: this.position.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      bodyYaw: this.bodyYaw
    };

    // Place traveler neatly on the shop's red fitting rug facing the camera with clear indoor framing!
    const rugX = shopInteractable.standX ?? this.position.x;
    const rugZ = shopInteractable.standZ ?? this.position.z;
    const rugSupportY = this._getSupportHeight(rugX, rugZ, (shopInteractable.standY ?? (this.position.y - this.eyeHeight)) + 0.5);
    this.position.set(rugX, rugSupportY + this.eyeHeight, rugZ);
    this.bodyYaw = shopInteractable.faceYaw ?? this.bodyYaw;

    this.cameraMode = 'shop';
    this._creatorSubject = 'traveler';
    this._creatorTarget = { ...CREATOR_PRESETS.shop_full };
    this._creatorCurrent = { ...CREATOR_PRESETS.shop_full };
    this.characterRig?.setFirstPersonHidden(false);
    this._syncRigTransforms();
    this._computeCreatorAnchor(this._creatorTargetWorld);
    this._creatorCurrentWorld.copy(this._creatorTargetWorld);
    this._syncCamera(1.0);
    this.onCameraModeChange?.('shop', { transitioning: false });
  }

  exitShop() {
    if (this.cameraMode !== 'shop') return;
    this._shopPreviewMounted = false;
    this._activeShop = null;
    this._creatorDragging = false;
    this.gameplayEngaged = true;

    // Look back naturally into the shop counter / previous facing yaw
    if (this._shopReturnState) {
      this.yaw = this._shopReturnState.yaw;
      this.pitch = THREE.MathUtils.clamp(this._shopReturnState.pitch, -0.35, 0.35);
      this._shopReturnState = null;
    }

    const targetMode = this.gameplayViewMode === 'first_person' ? 'first_person' : 'third_person';
    const fromPos = this.camera.position.clone();
    const fromQuat = this.camera.quaternion.clone();
    const fromBodyYaw = this.bodyYaw;
    const toBodyYaw = this.yaw + Math.PI;

    this.cameraMode = 'transition';
    this._transition = {
      elapsed: 0,
      duration: 0.62,
      fromPos,
      fromQuat,
      fromBodyYaw,
      toBodyYaw,
      fromOffsetFactor: 1.0,
      toOffsetFactor: 0.0,
      targetMode,
      fromCreator: true
    };
    this.onCameraModeChange?.(targetMode, { transitioning: true });
  }

  getNearbyInteractable() {
    if (!this.interactables || this.interactables.length === 0 || this.devMode || this.isMounted || this.isInPortraitMode() || this.cameraMode === 'transition') {
      return null;
    }
    const feetY = this.position.y - this.eyeHeight;
    let best = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.interactables.length; i++) {
      const item = this.interactables[i];
      const dy = Math.abs(feetY - item.y);
      if (dy > 2.4) continue;
      const dx = this.position.x - item.x;
      const dz = this.position.z - item.z;
      const dSq = dx * dx + dz * dz;
      const r = item.radius || 3.8;
      if (dSq <= r * r && dSq < bestDistSq) {
        best = item;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  setCreatorPreset(presetName) {
    const p = CREATOR_PRESETS[presetName];
    if (!p) return;
    this._creatorSubject = p.subject;
    this._creatorTarget.distance = p.distance;
    this._creatorTarget.heightFrac = p.heightFrac;
    this._creatorTarget.orbitYaw = p.orbitYaw;
    this._creatorTarget.orbitPitch = p.orbitPitch;
  }

  focusCreatorZone(zone) {
    const p = CREATOR_PRESETS[zone];
    if (!p) return;
    const switchedSubject = this._creatorSubject !== p.subject;
    this._creatorSubject = p.subject;
    this._creatorTarget.distance = p.distance;
    this._creatorTarget.heightFrac = p.heightFrac;
    this._creatorTarget.orbitPitch = p.orbitPitch;
    if (switchedSubject || ((zone === 'face' || zone === 'upper') && Math.abs(shortestAngleDelta(0, this._creatorTarget.orbitYaw)) > 1.7)) {
      this._creatorTarget.orbitYaw = p.orbitYaw;
    }
  }

  setPreferredGameplayView(mode) {
    if (mode !== 'first_person' && mode !== 'third_person') return;
    this.gameplayViewMode = mode;
  }

  enterGameplay(targetMode = this.gameplayViewMode, { faceWestAtSpawn = true, instant = false } = {}) {
    const mode = targetMode === 'first_person' ? 'first_person' : 'third_person';
    this.gameplayViewMode = mode;
    this.gameplayEngaged = true;
    this._creatorDragging = false;

    if (faceWestAtSpawn) {
      const sp = WORLD_CONFIG.settlements.portMerrick.spawn;
      const nearSpawn = Math.hypot(this.position.x - sp.x, this.position.z - sp.z) < 6;
      if (nearSpawn) {
        this.yaw = sp.yaw;
        this.pitch = -0.04;
      }
    }

    if (instant) {
      this.cameraMode = mode;
      this._transition = null;
      this.camera.clearViewOffset();
      this._syncRigTransforms();
      this.characterRig?.setFirstPersonHidden(mode === 'first_person');
      this._syncCamera(1.0);
      this.onCameraModeChange?.(mode, { transitioning: false });
      return;
    }

    const fromPos = this.camera.position.clone();
    const fromQuat = this.camera.quaternion.clone();
    const fromBodyYaw = this.bodyYaw;
    const toBodyYaw = this.yaw + Math.PI;

    this.cameraMode = 'transition';
    this._transition = {
      elapsed: 0,
      duration: 0.92,
      fromPos,
      fromQuat,
      fromBodyYaw,
      toBodyYaw,
      fromOffsetFactor: 1.0,
      toOffsetFactor: 0.0,
      targetMode: mode,
      fromCreator: true
    };
    this.onCameraModeChange?.(mode, { transitioning: true });
  }

  enterCreator() {
    if (this.devMode) this.setDevMode(false);
    if (this.isMounted) this.dismountHorse({ instant: true });
    if (this.activeWagon) this.exitWagon();
    if (this.isLeadingHorse) this.stopLeadingHorse();
    if (this.horseHitchedToWagon) this.unhitchHorseFromWagon(false);
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock?.();
    }
    this.keys.clear();
    this.velocity.set(0, 0, 0);
    this.gameplayEngaged = false;
    this._dragLooking = false;
    this.horseCalling = false;
    this._transition = null;
    this.cameraMode = 'creator';

    // Frame Traveler & Horse nicely side-by-side wherever the player is standing!
    const sp = WORLD_CONFIG.settlements.portMerrick.spawn;
    if (Math.hypot(this.position.x - sp.x, this.position.z - sp.z) < 6) {
      this.bodyYaw = Math.PI * 0.5 + 0.14;
      this.horsePosition.set(sp.x - 1.55, this.horsePosition.y, sp.z - 1.85);
      this.horseYaw = Math.PI * 0.34;
    } else {
      const sideX = Math.cos(this.bodyYaw) * 1.95 - Math.sin(this.bodyYaw) * 1.15;
      const sideZ = -Math.sin(this.bodyYaw) * 1.95 - Math.cos(this.bodyYaw) * 1.15;
      const hx = this.position.x + sideX;
      const hz = this.position.z + sideZ;
      const hy = this._getSupportHeight(hx, hz, this.position.y - this.eyeHeight + 0.5);
      this.horsePosition.set(hx, hy, hz);
      this.horseYaw = this.bodyYaw - 0.35;
    }

    this._creatorSubject = 'traveler';
    this._creatorTarget = { ...CREATOR_PRESETS.full };
    this._creatorCurrent = { ...CREATOR_PRESETS.full };
    this.characterRig?.setFirstPersonHidden(false);
    this._syncRigTransforms();
    this._computeCreatorAnchor(this._creatorTargetWorld);
    this._creatorCurrentWorld.copy(this._creatorTargetWorld);
    this._syncCamera(1.0);
    this.onCameraModeChange?.('creator', { transitioning: false });
  }

  togglePerspective() {
    if (this.isInPortraitMode() || this.devMode) return;
    const nextMode = this.gameplayViewMode === 'first_person' ? 'third_person' : 'first_person';
    this.gameplayViewMode = nextMode;

    const fromPos = this.camera.position.clone();
    const fromQuat = this.camera.quaternion.clone();

    if (nextMode === 'third_person') {
      this.characterRig?.setFirstPersonHidden(false);
      if (!this.isMounted && !this.activeWagon) {
        this.bodyYaw = this.yaw + Math.PI;
      }
      this._syncRigTransforms();
    }

    this.cameraMode = 'transition';
    this._transition = {
      elapsed: 0,
      duration: 0.28,
      fromPos,
      fromQuat,
      fromBodyYaw: this.bodyYaw,
      toBodyYaw: this.bodyYaw,
      fromOffsetFactor: 0.0,
      toOffsetFactor: 0.0,
      targetMode: nextMode,
      fromCreator: false
    };
    this.onCameraModeChange?.(nextMode, { transitioning: true });
  }

  // =========================================================================
  // Horse Mounting, Leading, Hitching & Wagon Boarding
  // =========================================================================

  canMountHorse() {
    if (!this.horseRig || this.isMounted || this.activeWagon || this.horseHitchedToWagon || this.devMode || this.isInPortraitMode() || this.cameraMode === 'transition') {
      return false;
    }
    const d = Math.hypot(this.position.x - this.horsePosition.x, this.position.z - this.horsePosition.z);
    return d <= 3.5;
  }

  canLeadHorse() {
    if (!this.horseRig || this.isMounted || this.activeWagon || this.isLeadingHorse || this.horseHitchedToWagon || this.devMode || this.isInPortraitMode() || this.cameraMode === 'transition') {
      return false;
    }
    const d = Math.hypot(this.position.x - this.horsePosition.x, this.position.z - this.horsePosition.z);
    return d <= 3.8;
  }

  getNearbyHitchingPost(refPos = this.position, maxDist = 4.2) {
    if (!refPos || !Array.isArray(this.interactables)) return null;
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.interactables.length; i++) {
      const it = this.interactables[i];
      if (!it || it.type !== 'hitching_post') continue;
      const d = Math.hypot(refPos.x - it.x, refPos.z - it.z);
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  hitchHorseToPost(post) {
    if (!post || !this.horseRig) return false;
    if (this.isMounted) this.dismountHorse({ instant: true });
    if (this.isLeadingHorse) this.stopLeadingHorse();
    this.horseCalling = false;
    this.horseFollowCaravan = false;
    this.horseHitchedToPost = post;
    // Park horse neatly facing the wooden rail (~1.65m out from post center)
    const dx = this.horsePosition.x - post.x;
    const dz = this.horsePosition.z - post.z;
    const len = Math.hypot(dx, dz) || 1;
    const parkX = post.x + (dx / len) * 1.65;
    const parkZ = post.z + (dz / len) * 1.65;
    const parkY = this._getSupportHeight(parkX, parkZ, post.y + 0.5);
    this.horsePosition.set(parkX, parkY, parkZ);
    this.horseYaw = Math.atan2(post.x - parkX, post.z - parkZ);
    this._horseSpeed = 0;
    this.leadRope.mesh.visible = true;
    const hName = this.horseRig.traits?.name || 'Horse';
    this.onHorseFollowToast?.(`Tied ${hName} to ${post.title || 'the hitching post'}.`, 'good');
    return true;
  }

  unhitchHorseFromPost(beginLeading = false) {
    if (!this.horseHitchedToPost) return false;
    this.horseHitchedToPost = null;
    this.leadRope.mesh.visible = false;
    if (beginLeading && !this.isMounted && !this.activeWagon) {
      this.isLeadingHorse = true;
      this.leadRope.mesh.visible = true;
    }
    return true;
  }

  startLeadingHorse() {
    if (!this.canLeadHorse()) return false;
    if (this.horseHitchedToPost) this.unhitchHorseFromPost(false);
    this.isLeadingHorse = true;
    this.horseCalling = false;
    this.leadRope.mesh.visible = true;
    return true;
  }

  stopLeadingHorse() {
    if (!this.isLeadingHorse) return false;
    this.isLeadingHorse = false;
    this.leadRope.mesh.visible = false;
    return true;
  }

  hitchHorseToWagon(wagon) {
    if (!wagon || !this.horseRig || !this.isLeadingHorse) return false;
    const slot = wagon.hitchHorse(this.horseRef);
    if (slot === -1) return false;
    this.isLeadingHorse = false;
    this.leadRope.mesh.visible = false;
    this.horseCalling = false;
    this.horseHitchedToWagon = wagon;
    this.horseHitchSlot = slot;
    this._horseSpeed = 0;
    this._syncHitchedHorseToWagon(wagon, slot);
    return true;
  }

  unhitchHorseFromWagon(beginLeading = true) {
    if (!this.horseHitchedToWagon) return false;
    const wagon = this.horseHitchedToWagon;
    wagon.unhitchHorse(this.horseRef);
    this.horseHitchedToWagon = null;
    this.horseHitchSlot = -1;
    // Step horse slightly ahead/beside shafts so it's clear of the tongue
    const nx = this.horsePosition.x + Math.sin(wagon.yaw) * 0.55;
    const nz = this.horsePosition.z + Math.cos(wagon.yaw) * 0.55;
    const ny = this._getSupportHeight(nx, nz, this.horsePosition.y + 0.5);
    this.horsePosition.set(nx, ny, nz);
    if (beginLeading && !this.isMounted && !this.activeWagon) {
      this.isLeadingHorse = true;
      this.leadRope.mesh.visible = true;
    }
    return true;
  }

  _canDriveCaravanWagon(wagon) {
    if (!wagon?._isNpcCaravan) return true;
    return wagon._caravanGroup?.playerContractRole === 'driver' || Boolean(wagon._stolenByPlayer);
  }

  enterWagon(wagon, seat = 'driver', { allowHijack = false } = {}) {
    if (!wagon || this.devMode || this.isInPortraitMode() || this.cameraMode === 'transition') return false;
    if (this.isMounted) this.dismountHorse({ instant: true });
    if (this.isLeadingHorse) this.stopLeadingHorse();

    const wantDriver = seat !== 'passenger';
    const isHijack = Boolean(wantDriver && wagon._isNpcCaravan && !this._canDriveCaravanWagon(wagon) && allowHijack);
    if (isHijack) {
      wagon._stolenByPlayer = true;
      this.npcHydrator?.reportCrime?.({
        crime: 'wagon_theft',
        pos: wagon.position,
        playerPos: this.position,
        stolenLabel: wagon._caravanGroup?.name || 'caravan wagon'
      });
      this.onHorseFollowToast?.('Hijacked the caravan wagon! Watch for witnesses!', 'danger');
    }
    const resolvedSeat = (wantDriver && (this._canDriveCaravanWagon(wagon) || isHijack)) ? 'driver' : 'passenger';

    this.activeWagon = wagon;
    this.wagonSeat = resolvedSeat;
    if (wagon._isNpcCaravan) {
      wagon._playerDriving = this.wagonSeat === 'driver';
    }
    this.velocity.set(0, 0, 0);
    this.gaitCruiseIndex = 0;
    this.bodyYaw = wagon.yaw;
    // Align camera gently forward along the wagon nose
    this.yaw = wagon.yaw + Math.PI;
    this._lookYawOffset = 0;
    this._syncRigTransforms();
    return true;
  }

  switchWagonSeat(targetSeat) {
    if (!this.activeWagon) return false;
    const next = targetSeat === 'passenger' ? 'passenger' : 'driver';
    if (this.wagonSeat === next) return false;
    if (next === 'driver' && !this._canDriveCaravanWagon(this.activeWagon)) {
      this.activeWagon._stolenByPlayer = true;
      this.npcHydrator?.reportCrime?.({
        crime: 'wagon_theft',
        pos: this.activeWagon.position,
        playerPos: this.position,
        stolenLabel: this.activeWagon._caravanGroup?.name || 'caravan wagon'
      });
      this.onHorseFollowToast?.('Seized the caravan reins — wagon theft!', 'danger');
    }
    this.wagonSeat = next;
    if (this.activeWagon._isNpcCaravan) {
      this.activeWagon._playerDriving = next === 'driver';
    }
    if (next === 'passenger') {
      this.gaitCruiseIndex = 0;
    }
    this._syncRigTransforms();
    return true;
  }

  exitWagon() {
    if (!this.activeWagon) return false;
    const w = this.activeWagon;
    if (w._isNpcCaravan) {
      w._playerDriving = false;
    }
    const seatSpec = this.wagonSeat === 'passenger' ? w.spec.passengerSeat : w.spec.driverSeat;
    const exitWorld = w.localToWorldPoint(seatSpec.exitX, 0, seatSpec.exitZ, this._tmpVecE);
    // Fallback to opposite side if obstructed
    const testEyeY = w.position.y + this.eyeHeight;
    if (this._collidesHorizontal(exitWorld.x, testEyeY, exitWorld.z, this.playerRadius, w.position.x, w.position.z, w)) {
      w.localToWorldPoint(-seatSpec.exitX, 0, seatSpec.exitZ, exitWorld);
    }
    const groundY = this._getSupportHeight(exitWorld.x, exitWorld.z, w.position.y + 0.6);
    this.activeWagon = null;
    this.wagonSeat = null;
    this.gaitCruiseIndex = 0;
    this._lookYawOffset = 0;
    this.position.set(exitWorld.x, groundY + this.eyeHeight, exitWorld.z);
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this._syncRigTransforms();
    return true;
  }

  /**
   * Starts a timed procedural player action animation (mount, forage, bandage, splint, drink, whoop, lasso, etc.).
   * Supports full-body committing actions (movement locked) or upper-body overlays (walk/ride while animating),
   * with sprint/aim cancellation and smooth 1st-person eye-tracking!
   */
  startAction(id, {
    duration = 1.0,
    label = '',
    upperBodyOnly = false,
    lockMovement = false,
    slowWalk = false,
    cancellable = true,
    gazeFollow = 0.85,
    horseHeightScale = 1.0,
    onComplete = null,
    onCancel = null
  } = {}) {
    if (!id || duration <= 0.01) {
      onComplete?.();
      return true;
    }
    if (this.activeAction) {
      if (!this.activeAction.cancellable) return false;
      this.cancelAction('replaced');
    }
    this.activeAction = {
      id,
      label,
      elapsed: 0,
      duration,
      upperBodyOnly,
      lockMovement,
      slowWalk,
      cancellable,
      gazeFollow,
      horseHeightScale,
      mountSide: arguments[1]?.mountSide || 'left',
      onComplete,
      onCancel
    };
    return true;
  }

  cancelAction(reason = 'cancelled') {
    const act = this.activeAction;
    if (!act || !act.cancellable) return false;
    this.activeAction = null;
    this._mountAnim = null;
    this.characterRig?.setActionPose(null);
    act.onCancel?.(reason);
    return true;
  }

  setContinuousAction(state) {
    this.continuousAction = state || null;
  }

  getActiveAction() {
    const act = this.activeAction;
    if (!act) return null;
    return {
      id: act.id,
      label: act.label,
      progress: THREE.MathUtils.clamp(act.elapsed / Math.max(0.01, act.duration), 0, 1),
      cancellable: act.cancellable
    };
  }

  isMovementLockedByAction() {
    return Boolean(this.activeAction?.lockMovement || this._mountAnim);
  }

  mountHorse({ instant = false } = {}) {
    if (!this.canMountHorse() || this._mountAnim) return false;
    if (this.horseHitchedToPost) this.unhitchHorseFromPost(false);
    if (this.isLeadingHorse) this.stopLeadingHorse();

    if (instant || !this.horseRig || this.devMode) {
      this.isMounted = true;
      this.horseCalling = false;
      this.velocity.set(0, 0, 0);
      this._horseSpeed = 0;
      this._horseVelY = 0;
      this.gaitCruiseIndex = 0;
      this.bodyYaw = this.horseYaw;
      this.yaw = this.horseYaw + Math.PI;
      this._lookYawOffset = 0;
      this._syncRigTransforms();
      return true;
    }

    // Proportional timed mount animation: climbs from exact ground position up onto horseRig's live saddle height!
    this.horseCalling = false;
    this.velocity.set(0, 0, 0);
    this._horseSpeed = 0;
    this._horseVelY = 0;
    this.gaitCruiseIndex = 0;

    const feetY = this.position.y - this.eyeHeight;
    const hScale = this.horseRig.getWithersHeight() / 1.56;
    const dur = THREE.MathUtils.clamp(0.82 + (hScale - 1.0) * 0.25, 0.74, 1.0);

    // Determine which side of the horse is closer (left = -cos/+sin, right = +cos/-sin) and unobstructed!
    const lx = this.horsePosition.x - Math.cos(this.horseYaw) * 0.92;
    const lz = this.horsePosition.z + Math.sin(this.horseYaw) * 0.92;
    const rx = this.horsePosition.x + Math.cos(this.horseYaw) * 0.92;
    const rz = this.horsePosition.z - Math.sin(this.horseYaw) * 0.92;
    const distL = Math.hypot(this.position.x - lx, this.position.z - lz);
    const distR = Math.hypot(this.position.x - rx, this.position.z - rz);
    let mountSide = distL <= distR ? 'left' : 'right';
    const eyeRefY = this.horsePosition.y + this.eyeHeight;
    if (mountSide === 'left' && this._collidesHorizontal(lx, eyeRefY, lz, this.playerRadius)) {
      mountSide = 'right';
    } else if (mountSide === 'right' && this._collidesHorizontal(rx, eyeRefY, rz, this.playerRadius)) {
      mountSide = 'left';
    }

    const stirrupX = mountSide === 'left' ? lx : rx;
    const stirrupZ = mountSide === 'left' ? lz : rz;
    const stirrupY = this._getSupportHeight(stirrupX, stirrupZ, this.horsePosition.y + 0.5);

    this._mountAnim = {
      kind: 'mount',
      mountSide,
      fromX: this.position.x,
      fromY: feetY,
      fromZ: this.position.z,
      fromYaw: this.bodyYaw,
      fromCamYaw: this.yaw,
      stirrupX,
      stirrupY,
      stirrupZ,
      horseHeightScale: hScale
    };

    return this.startAction('mount', {
      duration: dur,
      label: 'Mounting Horse',
      upperBodyOnly: false,
      lockMovement: true,
      cancellable: false,
      gazeFollow: 0.92,
      horseHeightScale: hScale,
      mountSide,
      onComplete: () => {
        this._mountAnim = null;
        this.isMounted = true;
        this.bodyYaw = this.horseYaw;
        this.yaw = this.horseYaw + Math.PI;
        this._lookYawOffset = 0;
        this._syncRigTransforms();
      }
    });
  }

  dismountHorse({ instant = false } = {}) {
    if (!this.isMounted || this._mountAnim) return false;

    // Step cleanly off the left side of the horse (or right side if left is obstructed by a wall)
    const leftX = this.horsePosition.x - Math.cos(this.horseYaw) * 1.15;
    const leftZ = this.horsePosition.z + Math.sin(this.horseYaw) * 1.15;
    const rightX = this.horsePosition.x + Math.cos(this.horseYaw) * 1.15;
    const rightZ = this.horsePosition.z - Math.sin(this.horseYaw) * 1.15;

    let outX = leftX;
    let outZ = leftZ;
    let mountSide = 'left';
    const baseEyeY = this.horsePosition.y + this.eyeHeight;
    if (this._collidesHorizontal(leftX, baseEyeY, leftZ, this.playerRadius)) {
      outX = rightX;
      outZ = rightZ;
      mountSide = 'right';
    }
    const groundY = this._getSupportHeight(outX, outZ, this.horsePosition.y + 0.5);

    if (instant || !this.horseRig || this.devMode) {
      this.isMounted = false;
      this._horseSpeed = 0;
      this.gaitCruiseIndex = 0;
      this._lookYawOffset = 0;
      this.position.set(outX, groundY + this.eyeHeight, outZ);
      this.velocity.set(0, 0, 0);
      this.grounded = true;
      this._syncRigTransforms();
      return true;
    }

    // Proportional timed dismount animation swinging smoothly from saddle down to ground!
    this._horseSpeed = 0;
    this.gaitCruiseIndex = 0;
    const hScale = this.horseRig.getWithersHeight() / 1.56;
    const dur = THREE.MathUtils.clamp(0.58 + (hScale - 1.0) * 0.18, 0.52, 0.74);
    this._mountAnim = {
      kind: 'dismount',
      mountSide,
      toX: outX,
      toY: groundY,
      toZ: outZ,
      fromYaw: this.horseYaw,
      fromCamYaw: this.yaw,
      stirrupX: outX,
      stirrupY: groundY,
      stirrupZ: outZ,
      horseHeightScale: hScale
    };

    return this.startAction('dismount', {
      duration: dur,
      label: 'Dismounting Horse',
      upperBodyOnly: false,
      lockMovement: true,
      cancellable: false,
      gazeFollow: 0.90,
      horseHeightScale: hScale,
      mountSide,
      onComplete: () => {
        this._mountAnim = null;
        this.isMounted = false;
        this._lookYawOffset = 0;
        this.position.set(outX, groundY + this.eyeHeight, outZ);
        this.bodyYaw = this.horseYaw;
        this.velocity.set(0, 0, 0);
        this.grounded = true;
        this._syncRigTransforms();
      }
    });
  }

  whistleHorse() {
    if (!this.horseRig || this.isMounted || this.activeWagon || this.isLeadingHorse || this.horseHitchedToWagon || this.devMode || this.isInPortraitMode()) return;
    if (this.horseHitchedToPost) this.unhitchHorseFromPost(false);
    const dist = Math.hypot(this.position.x - this.horsePosition.x, this.position.z - this.horsePosition.z);
    if (dist <= 3.5) return;
    // If horse was left very far away (e.g. across the 40 km world), bring it within earshot behind player
    if (dist > 55) {
      const spawnDist = 14.0;
      const hx = this.position.x + Math.sin(this.yaw) * spawnDist;
      const hz = this.position.z + Math.cos(this.yaw) * spawnDist;
      const hy = this._getSupportHeight(hx, hz, this.position.y - this.eyeHeight + 1.0);
      this.horsePosition.set(hx, hy, hz);
      this.horseYaw = Math.atan2(this.position.x - hx, this.position.z - hz);
    }
    this.horseCalling = true;
    this.startAction('whistle', {
      duration: 0.55,
      label: 'Whistling Horse',
      upperBodyOnly: true,
      cancellable: false,
      gazeFollow: 0.42
    });
  }

  _getEffectiveGaitIndex(maxGait = 4) {
    if (this.keys.has('KeyW')) {
      const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      return sprinting ? Math.min(4, maxGait) : 1; // Hold W = Walk, Hold Shift+W = Gallop (returns to Standstill on release!)
    }
    if (this.keys.has('KeyS')) return this.gaitCruiseIndex > 0 ? 0 : -1;
    return THREE.MathUtils.clamp(this.gaitCruiseIndex, -1, maxGait);
  }

  getInteractionPrompt() {
    if (this.devMode || this.isInPortraitMode() || this.cameraMode === 'transition' || this.isGameplayBlocked?.()) {
      return null;
    }

    // 1. Inside a Wagon (Driver's Seat or Passenger Bed/Cabin)
    if (this._mountAnim && this.horseRig && this.activeAction) {
      // Two-stage side-aware mount/dismount:
      // Stage A (0..0.28): step cleanly to the horse's nearest stirrup & face the saddle!
      // Stage B (0.28..1.0): hoist up & swing leg over the saddle into horseYaw (reverse on dismount).
      const ma = this._mountAnim;
      const p = THREE.MathUtils.clamp(this.activeAction.elapsed / Math.max(0.01, this.activeAction.duration), 0, 1);
      const seatPos = this.horseRig.getRiderAnchorWorldPosition(this._tmpVecD);
      const saddleOffsetZ = 0.05;
      const saddleX = this.horsePosition.x + Math.sin(this.horseYaw) * saddleOffsetZ;
      const saddleZ = this.horsePosition.z + Math.cos(this.horseYaw) * saddleOffsetZ;
      const saddleRootY = seatPos.y - this.characterRig._pelvisBaseY * 0.20;
      const seatedEyeY = this.horsePosition.y + this.horseRig.getWithersHeight() * 0.94 + this.characterHeight * 0.44;
      const sideSign = ma.mountSide === 'right' ? -1 : 1;
      const stirrupFaceYaw = this.horseYaw + sideSign * Math.PI * 0.5;

      let curX, curY, curZ, curYaw, curEyeY;
      if (ma.kind === 'mount') {
        if (p < 0.28) {
          const t1 = p / 0.28;
          const s1 = t1 * t1 * (3 - 2 * t1);
          curX = THREE.MathUtils.lerp(ma.fromX, ma.stirrupX, s1);
          curY = THREE.MathUtils.lerp(ma.fromY, ma.stirrupY, s1);
          curZ = THREE.MathUtils.lerp(ma.fromZ, ma.stirrupZ, s1);
          curYaw = ma.fromYaw + shortestAngleDelta(ma.fromYaw, stirrupFaceYaw) * s1;
          curEyeY = curY + this.eyeHeight;
        } else {
          const t2 = (p - 0.28) / 0.72;
          const s2 = t2 * t2 * (3 - 2 * t2);
          const arcLift = Math.sin(s2 * Math.PI) * 0.18 * (ma.horseHeightScale || 1.0);
          curX = THREE.MathUtils.lerp(ma.stirrupX, saddleX, s2);
          curY = THREE.MathUtils.lerp(ma.stirrupY, saddleRootY, s2) + arcLift;
          curZ = THREE.MathUtils.lerp(ma.stirrupZ, saddleZ, s2);
          curYaw = stirrupFaceYaw + shortestAngleDelta(stirrupFaceYaw, this.horseYaw) * s2;
          curEyeY = THREE.MathUtils.lerp(ma.stirrupY + this.eyeHeight, seatedEyeY, s2);
        }
        // Smoothly align camera yaw toward horse forward so 1st-person has zero snap on completion!
        const camGoal = this.horseYaw + Math.PI;
        this.yaw = ma.fromCamYaw + shortestAngleDelta(ma.fromCamYaw, camGoal) * (p * p * (3 - 2 * p));
      } else {
        // Dismount: swing smoothly down from saddle to the chosen side ground point
        const s = p * p * (3 - 2 * p);
        const arcLift = Math.sin(s * Math.PI) * 0.16 * (ma.horseHeightScale || 1.0);
        curX = THREE.MathUtils.lerp(saddleX, ma.toX, s);
        curY = THREE.MathUtils.lerp(saddleRootY, ma.toY, s) + arcLift;
        curZ = THREE.MathUtils.lerp(saddleZ, ma.toZ, s);
        curYaw = this.horseYaw + shortestAngleDelta(this.horseYaw, stirrupFaceYaw) * Math.sin(s * Math.PI * 0.65);
        curEyeY = THREE.MathUtils.lerp(seatedEyeY, ma.toY + this.eyeHeight, s);
      }

      this.characterRig.group.position.set(curX, curY, curZ);
      this.characterRig.group.rotation.y = curYaw;
      this.bodyYaw = curYaw;
      this.position.set(curX, curEyeY, curZ);
    } else if (this.activeWagon) {
      const w = this.activeWagon;
      const hitched = w.getHitchedCount();
      const req = w.spec.requiredHorses;
      if (this.wagonSeat === 'driver') {
        if (hitched === 0) {
          return {
            key: 'T',
            text: `${w.spec.name} (0/${req} Horses) — Lead horse to front shafts · [B] ${w.spec.passengerSeat.label} · [T] Exit`
          };
        }
        const maxAllowed = hitched < req ? Math.min(2, w.spec.maxGait) : w.spec.maxGait;
        const gait = getHorseGaitByIndex(this._getEffectiveGaitIndex(maxAllowed));
        const pullNote = hitched < req ? ` (${hitched}/${req} Heavy Pull)` : ` (${hitched}/${req})`;
        return {
          key: 'E/Q',
          text: `${w.spec.name}${pullNote} · ${gait.label} · [E] Faster [Q] Slower [W] Walk [A/D] Steer [B] ${w.spec.passengerSeat.label} [T] Exit`
        };
      }
      const canDriveCaravan = this._canDriveCaravanWagon(w);
      return {
        key: canDriveCaravan ? 'E' : 'T',
        text: w._isNpcCaravan
          ? (canDriveCaravan
            ? `Caravan Wagon (Passenger — NPC Driving) · [E] Take Reins · [Y] Horse Follow: ${this.horseFollowCaravan ? 'ON' : 'OFF'} · [T] Hop Out`
            : `Caravan Wagon (Passenger — Teamster Driving) · [Y] Horse Follow: ${this.horseFollowCaravan ? 'ON' : 'OFF'} · [T] Hop Out`)
          : `${w.spec.name} (${w.spec.passengerSeat.label}) · [E] Driver's Seat · [T] Exit Wagon`
      };
    }

    // 2. Mounted on Horseback
    if (this.isMounted && this.horseRig) {
      const hName = this.horseRig.traits.name || 'Horse';
      const gait = getHorseGaitByIndex(this._getEffectiveGaitIndex(4));
      const stamPct = Math.round((this.horseStamina / Math.max(1, this.horseMaxStamina)) * 100);
      const exhaustTag = this._horseExhausted ? ' [Winded]' : '';
      const nearPost = this.getNearbyHitchingPost(this.horsePosition, 4.4);
      const hitchTag = nearPost ? ' · [R] Tie to Hitching Post' : '';
      const followTag = this.getCaravanToFollow?.() ? ` · [Y] Follow Caravan: ${this.horseFollowCaravan ? 'ON' : 'OFF'}` : '';
      return {
        key: 'E/Q',
        text: `${hName} · ${gait.label} · Stamina ${stamPct}%${exhaustTag}${hitchTag}${followTag} · [G] Whoop · [L] Lasso · [Z] Crew · [T] Dismount`
      };
    }

    // 3. On Foot — Leading Horse
    if (this.isLeadingHorse && this.horseRig) {
      const hName = this.horseRig.traits.name || 'Horse';
      const nearPost = this.getNearbyHitchingPost(this.position, 4.4);
      if (nearPost) {
        return {
          key: 'T',
          text: `Tie ${hName} to ${nearPost.title || 'Hitching Post'} · [R] Stop Leading`
        };
      }
      const nearWagon = this.wagonManager?.queryNearbyWagonInteraction(this.position, {
        isLeadingHorse: true,
        playerHorseRef: this.horseRef
      });
      if (nearWagon && nearWagon.zone === 'hitch') {
        const w = nearWagon.wagon;
        return {
          key: 'T',
          text: `Hitch ${hName} to ${w.spec.name} (${w.getHitchedCount()}/${w.spec.requiredHorses}) · [R] Stop Leading`
        };
      }
      return { key: 'R', text: `Leading ${hName} — Walk to a hitching post or wagon shafts & press [T] · [R] Stop Leading` };
    }

    // 4. Outfitter Wardrobe, General Store, Barber Parlor & Wanted Notice Board
    const shop = this.getNearbyInteractable();
    if (shop && shop.type === 'outfitter_shop') {
      return { key: 'E', text: `Try On & Buy Clothing — ${shop.title}` };
    }
    if (shop && shop.type === 'provisions_shop') {
      return { key: 'E', text: `Provisions, Gear & Gold Assayer — ${shop.title}` };
    }
    if (shop && shop.type === 'barber_shop') {
      return { key: 'E', text: `Barber & Shaving Parlor — ${shop.title}` };
    }
    if (shop && shop.type === 'wanted_board') {
      return { key: 'E', text: `Read Wanted & Frontier Notices — ${shop.title}` };
    }

    // 4a. Nearby Unowned Corral Horse / Stable Wagon (Steal with [T] — only witnessed if seen!)
    const stealable = this.queryStealableAsset?.(this.position);
    if (stealable) {
      if (stealable.kind === 'corral_horse') {
        return {
          key: 'T',
          text: `Steal ${stealable.record.traits.name} (${stealable.record.breedLabel}) · [E] Livery Shop`
        };
      }
      if (stealable.kind === 'stable_wagon') {
        return {
          key: 'T',
          text: `Steal ${stealable.record.spec.name} (Unowned) · [E] Livery Shop`
        };
      }
    }

    // 4b. World Survival Interactions (Campfire Cooking/Resting, Gold Panning Claims, Fresh Water Refill)
    const extra = this.getExtraInteractionPrompt?.();
    if (extra) {
      return { key: extra.key || 'E', text: extra.text };
    }

    // 5. Nearby Wagon (Drive, Board Bed/Cabin, Hijack, or Unhitch Horse) — includes NPC Caravan Wagons!
    const nearWagon = this.wagonManager?.queryNearbyWagonInteraction(this.position, {
      isLeadingHorse: false,
      playerHorseRef: this.horseRef
    }) || this.npcHydrator?.queryNearbyCaravanWagon(this.position);
    if (nearWagon) {
      const w = nearWagon.wagon;
      if (w._isNpcCaravan) {
        const gName = nearWagon.group?.name || 'Caravan';
        if (this._canDriveCaravanWagon(w)) {
          return nearWagon.zone === 'driver'
            ? { key: 'T', text: `Take Reins — Caravan Wagon (${gName}) · [B] Ride Passenger` }
            : { key: 'T', text: `Ride Passenger — Caravan Wagon (${gName}) · [B] Take Reins` };
        }
        return nearWagon.zone === 'driver'
          ? { key: 'T', text: `Ride Passenger (${gName}) · [B] Hijack Reins (Wagon Theft!)` }
          : { key: 'T', text: `Ride Passenger — Caravan Wagon (${gName}) · [B] Hijack Reins` };
      }
      const hName = this.horseRig?.traits.name || 'Horse';
      const hitchInfo = `(${w.getHitchedCount()}/${w.spec.requiredHorses} Horses)`;
      const unhitchHint = nearWagon.hasPlayerHorseHitched ? ` · [R] Unhitch ${hName}` : '';
      if (nearWagon.zone === 'unhitch') {
        return { key: 'R', text: `Unhitch & Lead ${hName} from ${w.spec.name}` };
      }
      if (nearWagon.zone === 'driver') {
        return { key: 'T', text: `Ride / Drive ${w.spec.name} ${hitchInfo} · [B] ${w.spec.passengerSeat.label}${unhitchHint}` };
      }
      return { key: 'T', text: `Ride ${w.spec.name} (${w.spec.passengerSeat.label}) · [B] Driver's Seat${unhitchHint}` };
    }

    // 5b. Nearby Hydrated Frontier NPC (Greet / Rob Held-Up Victim / Call Holdup when armed!)
    const nearNpc = this.npcHydrator?.getNearestInteractableNpc(this.position, 3.2);
    if (nearNpc) {
      if (nearNpc.combatState === 'held_up') {
        return { key: 'E', text: `Demand / Rob ${nearNpc.profile.fullName} (Hands Up!)` };
      }
      const holdupSuffix = this.isWeaponArmed?.() ? ' · [C] Call Holdup' : '';
      return { key: 'E', text: `Greet ${nearNpc.profile.fullName} · ${nearNpc.activityLabel}${holdupSuffix}` };
    }

    // 5c. Live Holdup prompt when armed & facing nearby NPCs (within 14m)
    if (this.isWeaponArmed?.() && this.npcHydrator?.getNearbyHoldupCount) {
      this.camera.getWorldDirection(this._tmpVecA);
      const hCount = this.npcHydrator.getNearbyHoldupCount(this.position, this._tmpVecA);
      if (hCount > 0) {
        return { key: 'C', text: `Call a Holdup! (${hCount} ${hCount === 1 ? 'person' : 'people'} in sight)` };
      }
    }

    // 6. Nearby Horse (Mount, Lead, or Untie from Hitching Post)
    if (!this.horseRig) return null;
    const hName = this.horseRig.traits.name || 'Horse';
    const dist = Math.hypot(this.position.x - this.horsePosition.x, this.position.z - this.horsePosition.z);
    if (!this.horseHitchedToWagon && dist <= 3.5) {
      if (this.horseHitchedToPost) {
        return { key: 'T', text: `Untie & Mount ${hName} · [R] Untie & Lead ${hName}` };
      }
      return { key: 'T', text: `Mount ${hName} · [R] Lead ${hName}` };
    }
    if (!this.horseHitchedToWagon && dist > 14 && !this.horseCalling) {
      return { key: 'G', text: `Whistle for ${hName}` };
    }
    if (this.horseCalling) {
      return { key: 'G', text: `${hName} is trotting over...` };
    }
    return null;
  }

  _bindEvents() {
    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.isLocked;
      this.isLocked = document.pointerLockElement === this.domElement;
      if (this.isLocked) {
        this.gameplayEngaged = true;
      } else if (wasLocked) {
        this.gameplayEngaged = false;
        this.keys.clear();
      }
      this.onLockChange?.(this.isLocked);
    });

    this.domElement.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      if (this.isInPortraitMode()) {
        this._creatorDragging = true;
        this._creatorLastX = e.clientX;
        this._creatorLastY = e.clientY;
        this.domElement.style.cursor = 'grabbing';
        return;
      }
      if (!this.isLocked && this.cameraMode !== 'transition' && !this.isGameplayBlocked?.()) {
        this.requestPointerLock();
        this._dragLooking = true;
        this._dragLookLastX = e.clientX;
        this._dragLookLastY = e.clientY;
      }
    });

    window.addEventListener('pointerup', () => {
      if (this._creatorDragging) {
        this._creatorDragging = false;
        this.domElement.style.cursor = this.isInPortraitMode() ? 'grab' : '';
      }
      this._dragLooking = false;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.isInPortraitMode() && this._creatorDragging) {
        const dx = e.clientX - this._creatorLastX;
        const dy = e.clientY - this._creatorLastY;
        this._creatorLastX = e.clientX;
        this._creatorLastY = e.clientY;

        this._creatorTarget.orbitYaw -= dx * 0.0085;
        this._creatorTarget.orbitPitch = THREE.MathUtils.clamp(
          this._creatorTarget.orbitPitch + dy * 0.0055,
          -0.36,
          0.55
        );
        return;
      }
      if (this._dragLooking && !this.isLocked && !this.isInPortraitMode()) {
        const dx = e.clientX - this._dragLookLastX;
        const dy = e.clientY - this._dragLookLastY;
        this._dragLookLastX = e.clientX;
        this._dragLookLastY = e.clientY;
        const sensitivity = 0.0042 * (this.mouseSensitivity || 1.0);
        this.yaw -= dx * sensitivity;
        this._clampMountedLookYaw();
        const minPitch = this.cameraMode === 'third_person' ? -0.92 : -Math.PI / 2 + 0.02;
        const maxPitch = this.cameraMode === 'third_person' ? 1.15 : Math.PI / 2 - 0.02;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sensitivity, minPitch, maxPitch);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      if (this.isInPortraitMode()) return;
      const sensitivity = 0.0021 * (this.mouseSensitivity || 1.0);
      this.yaw -= e.movementX * sensitivity;
      this._clampMountedLookYaw();
      const minPitch = this.cameraMode === 'third_person' ? -0.92 : -Math.PI / 2 + 0.02;
      const maxPitch = this.cameraMode === 'third_person' ? 1.15 : Math.PI / 2 - 0.02;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sensitivity, minPitch, maxPitch);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      if (this.isInPortraitMode() || this.cameraMode === 'transition' || this.isGameplayBlocked?.()) return;

      this.keys.add(e.code);

      if (e.code === 'Space' && !e.repeat && this.isBreakInActive?.()) {
        e.preventDefault();
        this.onBreakInSpace?.();
        return;
      }

      // Guardrail on Dev Fly Mode so jam players don't accidentally hit F:
      // Requires Shift+F or F2 (or single-key F when ?dev=1 or already in Dev Mode to exit)
      if (e.code === 'F2' || (e.code === 'KeyF' && (e.shiftKey || this.devMode || this._devKeyUnlocked))) {
        e.preventDefault();
        this.setDevMode(!this.devMode);
      } else if (e.code === 'KeyV') {
        e.preventDefault();
        this.togglePerspective();
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        this.toggleHitboxDebug();
      } else if (e.code === 'KeyW' && !this.devMode) {
        // Pressing W while mounted or driving disables cruise control and jumps to Walk (Standstill on release!)
        if (this.isMounted || (this.activeWagon && this.wagonSeat === 'driver')) {
          this.gaitCruiseIndex = 0;
        }
      } else if (e.code === 'KeyS' && !this.devMode) {
        if (this.isMounted || (this.activeWagon && this.wagonSeat === 'driver')) {
          if (this.gaitCruiseIndex > 0) this.gaitCruiseIndex = 0;
        }
      } else if (e.code === 'KeyE' && !this.devMode && !e.repeat) {
        if (this.isMounted) {
          this.gaitCruiseIndex = Math.min(4, this.gaitCruiseIndex + 1);
        } else if (this.activeWagon) {
          if (this.wagonSeat === 'driver') {
            const hitched = this.activeWagon.getHitchedCount();
            if (hitched > 0) {
              const req = this.activeWagon.spec.requiredHorses;
              const maxAllowed = hitched < req ? Math.min(2, this.activeWagon.spec.maxGait) : this.activeWagon.spec.maxGait;
              this.gaitCruiseIndex = Math.min(maxAllowed, this.gaitCruiseIndex + 1);
            }
          } else {
            this.switchWagonSeat('driver');
          }
        } else if (!this.isLeadingHorse) {
          const shop = this.getNearbyInteractable();
          if (shop && shop.type === 'outfitter_shop') {
            this.onOpenShop?.(shop);
          } else if (shop && shop.type === 'provisions_shop') {
            this.onOpenProvisions?.(shop);
          } else if (shop && shop.type === 'barber_shop') {
            this.onOpenBarber?.(shop);
          } else if (shop && shop.type === 'wanted_board') {
            this.onOpenWantedBoard?.(shop);
          } else {
            const extra = this.getExtraInteractionPrompt?.();
            if (extra && typeof extra.onTrigger === 'function') {
              extra.onTrigger();
            } else {
              const nearNpc = this.npcHydrator?.getNearestInteractableNpc(this.position, 3.2);
              if (nearNpc) {
                this.npcHydrator.setTalkingNpc(nearNpc.id, 9.0);
                this.onInteractNpc?.(nearNpc);
              }
            }
          }
        }
      } else if (e.code === 'KeyT' && !this.devMode && !e.repeat) {
        if (this.isMounted) {
          this.dismountHorse();
        } else if (this.activeWagon) {
          this.exitWagon();
        } else if (this.isLeadingHorse) {
          const nearPost = this.getNearbyHitchingPost(this.position, 4.4);
          if (nearPost) {
            this.hitchHorseToPost(nearPost);
          } else {
            const nearWagon = this.wagonManager?.queryNearbyWagonInteraction(this.position, {
              isLeadingHorse: true,
              playerHorseRef: this.horseRef
            });
            if (nearWagon && nearWagon.zone === 'hitch') {
              this.hitchHorseToWagon(nearWagon.wagon);
            }
          }
        } else {
          const tamedStarted = this.onTryWildHorseTame?.();
          if (tamedStarted) return;
          const stealable = this.queryStealableAsset?.(this.position);
          if (stealable) {
            this.onStealAsset?.(stealable);
          } else {
            const nearWagon = this.wagonManager?.queryNearbyWagonInteraction(this.position, {
              isLeadingHorse: false,
              playerHorseRef: this.horseRef
            }) || this.npcHydrator?.queryNearbyCaravanWagon(this.position);
            if (nearWagon && (nearWagon.zone === 'driver' || nearWagon.zone === 'passenger')) {
              this.enterWagon(nearWagon.wagon, nearWagon.zone);
            } else if (this.canMountHorse()) {
              this.mountHorse();
            }
          }
        }
      } else if (e.code === 'KeyQ' && !this.devMode && !e.repeat) {
        if (this.isMounted) {
          this.gaitCruiseIndex = Math.max(-1, this.gaitCruiseIndex - 1);
        } else if (this.activeWagon && this.wagonSeat === 'driver' && this.activeWagon.getHitchedCount() > 0) {
          this.gaitCruiseIndex = Math.max(-1, this.gaitCruiseIndex - 1);
        }
      } else if (e.code === 'KeyB' && !this.devMode && !e.repeat) {
        if (this._mountAnim && this.horseRig && this.activeAction) {
      // Two-stage side-aware mount/dismount:
      // Stage A (0..0.28): step cleanly to the horse's nearest stirrup & face the saddle!
      // Stage B (0.28..1.0): hoist up & swing leg over the saddle into horseYaw (reverse on dismount).
      const ma = this._mountAnim;
      const p = THREE.MathUtils.clamp(this.activeAction.elapsed / Math.max(0.01, this.activeAction.duration), 0, 1);
      const seatPos = this.horseRig.getRiderAnchorWorldPosition(this._tmpVecD);
      const saddleOffsetZ = 0.05;
      const saddleX = this.horsePosition.x + Math.sin(this.horseYaw) * saddleOffsetZ;
      const saddleZ = this.horsePosition.z + Math.cos(this.horseYaw) * saddleOffsetZ;
      const saddleRootY = seatPos.y - this.characterRig._pelvisBaseY * 0.20;
      const seatedEyeY = this.horsePosition.y + this.horseRig.getWithersHeight() * 0.94 + this.characterHeight * 0.44;
      const sideSign = ma.mountSide === 'right' ? -1 : 1;
      const stirrupFaceYaw = this.horseYaw + sideSign * Math.PI * 0.5;

      let curX, curY, curZ, curYaw, curEyeY;
      if (ma.kind === 'mount') {
        if (p < 0.28) {
          const t1 = p / 0.28;
          const s1 = t1 * t1 * (3 - 2 * t1);
          curX = THREE.MathUtils.lerp(ma.fromX, ma.stirrupX, s1);
          curY = THREE.MathUtils.lerp(ma.fromY, ma.stirrupY, s1);
          curZ = THREE.MathUtils.lerp(ma.fromZ, ma.stirrupZ, s1);
          curYaw = ma.fromYaw + shortestAngleDelta(ma.fromYaw, stirrupFaceYaw) * s1;
          curEyeY = curY + this.eyeHeight;
        } else {
          const t2 = (p - 0.28) / 0.72;
          const s2 = t2 * t2 * (3 - 2 * t2);
          const arcLift = Math.sin(s2 * Math.PI) * 0.18 * (ma.horseHeightScale || 1.0);
          curX = THREE.MathUtils.lerp(ma.stirrupX, saddleX, s2);
          curY = THREE.MathUtils.lerp(ma.stirrupY, saddleRootY, s2) + arcLift;
          curZ = THREE.MathUtils.lerp(ma.stirrupZ, saddleZ, s2);
          curYaw = stirrupFaceYaw + shortestAngleDelta(stirrupFaceYaw, this.horseYaw) * s2;
          curEyeY = THREE.MathUtils.lerp(ma.stirrupY + this.eyeHeight, seatedEyeY, s2);
        }
        // Smoothly align camera yaw toward horse forward so 1st-person has zero snap on completion!
        const camGoal = this.horseYaw + Math.PI;
        this.yaw = ma.fromCamYaw + shortestAngleDelta(ma.fromCamYaw, camGoal) * (p * p * (3 - 2 * p));
      } else {
        // Dismount: swing smoothly down from saddle to the chosen side ground point
        const s = p * p * (3 - 2 * p);
        const arcLift = Math.sin(s * Math.PI) * 0.16 * (ma.horseHeightScale || 1.0);
        curX = THREE.MathUtils.lerp(saddleX, ma.toX, s);
        curY = THREE.MathUtils.lerp(saddleRootY, ma.toY, s) + arcLift;
        curZ = THREE.MathUtils.lerp(saddleZ, ma.toZ, s);
        curYaw = this.horseYaw + shortestAngleDelta(this.horseYaw, stirrupFaceYaw) * Math.sin(s * Math.PI * 0.65);
        curEyeY = THREE.MathUtils.lerp(seatedEyeY, ma.toY + this.eyeHeight, s);
      }

      this.characterRig.group.position.set(curX, curY, curZ);
      this.characterRig.group.rotation.y = curYaw;
      this.bodyYaw = curYaw;
      this.position.set(curX, curEyeY, curZ);
    } else if (this.activeWagon) {
          this.switchWagonSeat(this.wagonSeat === 'driver' ? 'passenger' : 'driver');
        } else if (!this.isMounted && !this.isLeadingHorse) {
          const nearWagon = this.wagonManager?.queryNearbyWagonInteraction(this.position, {
            isLeadingHorse: false,
            playerHorseRef: this.horseRef
          }) || this.npcHydrator?.queryNearbyCaravanWagon(this.position);
          if (nearWagon) {
            const isUncontractedCaravan = nearWagon.wagon._isNpcCaravan && !this._canDriveCaravanWagon(nearWagon.wagon);
            const altSeat = isUncontractedCaravan ? 'driver' : (nearWagon.zone === 'driver' ? 'passenger' : 'driver');
            this.enterWagon(nearWagon.wagon, altSeat, { allowHijack: isUncontractedCaravan });
          }
        }
      } else if (e.code === 'KeyR' && !this.devMode && !e.repeat) {
        if (this.isWeaponArmed?.()) return;
        if (this.isMounted) {
          const nearPost = this.getNearbyHitchingPost(this.horsePosition, 4.4);
          if (nearPost) {
            this.hitchHorseToPost(nearPost);
          }
        } else if (this.isLeadingHorse) {
          this.stopLeadingHorse();
        } else if (!this.activeWagon) {
          const nearWagon = this.wagonManager?.queryNearbyWagonInteraction(this.position, {
            isLeadingHorse: false,
            playerHorseRef: this.horseRef
          });
          if (nearWagon && nearWagon.hasPlayerHorseHitched) {
            this.unhitchHorseFromWagon(true);
          } else if (this.horseHitchedToPost && Math.hypot(this.position.x - this.horsePosition.x, this.position.z - this.horsePosition.z) <= 3.8) {
            this.unhitchHorseFromPost(true);
          } else if (this.canLeadHorse()) {
            this.startLeadingHorse();
          }
        }
      } else if (e.code === 'KeyG' && !this.devMode && !e.repeat) {
        if (this.isMounted) {
          this.onDroverWhoop?.();
        } else {
          this.whistleHorse();
        }
      } else if (e.code === 'KeyL' && !this.devMode && !e.repeat) {
        this.onToggleLasso?.();
      } else if (e.code === 'KeyK' && !this.devMode && !e.repeat) {
        this.onYankLasso?.();
      } else if (e.code === 'KeyZ' && !this.devMode && !e.repeat) {
        this.onToggleCrewBar?.();
      } else if (e.code === 'KeyY' && !this.devMode && !e.repeat) {
        const grp = this.getCaravanToFollow?.();
        if (!this.horseFollowCaravan && !grp) {
          this.onHorseFollowToast?.('Join or ride near a caravan first to toggle Horse Follow Caravan!', 'info');
        } else {
          this.horseFollowCaravan = !this.horseFollowCaravan;
          const hName = this.horseRig?.traits?.name || 'Your horse';
          this.onHorseFollowToast?.(
            this.horseFollowCaravan
              ? `${hName} will now follow the caravan automatically (even while you ride the wagon or walk)!`
              : `${hName} stopped following the caravan.`,
            'good'
          );
        }
      } else if (e.code === 'BracketLeft') {
        this.setFlySpeed(this.flySpeed * 0.78);
      } else if (e.code === 'BracketRight') {
        this.setFlySpeed(this.flySpeed * 1.28);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (this.isInPortraitMode()) {
          if (e.target !== this.domElement) return;
          const minD = this._creatorSubject === 'traveler' ? 0.52 : 1.05;
          const maxD = this.cameraMode === 'shop' ? 2.85 : (this._creatorSubject === 'traveler' ? 3.65 : 5.4);
          const nextDist = THREE.MathUtils.clamp(
            this._creatorTarget.distance + e.deltaY * 0.0014,
            minD,
            maxD
          );
          this._creatorTarget.distance = nextDist;
          if (this._creatorSubject === 'traveler' && this.cameraMode === 'creator') {
            const zoomT = 1.0 - THREE.MathUtils.clamp((nextDist - 0.54) / (2.50 - 0.54), 0, 1);
            this._creatorTarget.heightFrac = THREE.MathUtils.lerp(0.51, 0.915, zoomT);
          }
          return;
        }
        if (this.devMode) {
          const factor = e.deltaY < 0 ? 1.18 : 0.84;
          this.setFlySpeed(this.flySpeed * factor);
        } else if (this.cameraMode === 'third_person' && (this.isLocked || this.gameplayEngaged)) {
          this.thirdPersonDistance = THREE.MathUtils.clamp(
            this.thirdPersonDistance + e.deltaY * 0.0022,
            1.85,
            5.8
          );
        }
      },
      { passive: true }
    );
  }

  requestPointerLock() {
    if (this.isInPortraitMode()) return;
    this.gameplayEngaged = true;
    try {
      const maybePromise = this.domElement.requestPointerLock?.();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          this.onLockChange?.(false);
        });
      }
    } catch {
      this.onLockChange?.(false);
    }
  }

  setDevMode(enabled) {
    if (this.isInPortraitMode()) return;
    if (enabled && this.isMounted) this.dismountHorse();
    if (enabled && this.activeWagon) this.exitWagon();
    if (enabled && this.isLeadingHorse) this.stopLeadingHorse();
    this.devMode = enabled;
    this.velocity.set(0, 0, 0);
    if (enabled) {
      this.characterRig?.setFirstPersonHidden(true);
    } else {
      const minY = this._getSupportHeight(this.position.x, this.position.z, this.position.y - this.eyeHeight) + this.eyeHeight;
      if (this.position.y < minY) this.position.y = minY;
      this.characterRig?.setFirstPersonHidden(this.gameplayViewMode === 'first_person');
      this.cameraMode = this.gameplayViewMode;
    }
    this.onModeChange?.(this.devMode);
  }

  setFlySpeed(speed) {
    this.flySpeed = THREE.MathUtils.clamp(Math.round(speed * 10) / 10, 2, 450);
    this.onFlySpeedChange?.(this.flySpeed);
  }

  teleportTo(x, z, yaw = Math.PI / 2) {
    if (this.activeWagon) this.exitWagon();
    if (this.isLeadingHorse) this.stopLeadingHorse();
    if (this.horseHitchedToWagon) this.unhitchHorseFromWagon(false);
    this.onTeleport?.(x, z);
    const groundY = getTerrainHeight(x, z);
    const baseY = this._getSupportHeight(x, z, groundY + 0.5);
    const surfaceY = Math.max(groundY, baseY);

    this.yaw = yaw;
    this.bodyYaw = yaw + Math.PI;
    this.pitch = -0.04;
    this.velocity.set(0, 0, 0);
    this.grounded = true;
    this.horseCalling = false;

    if (this.isMounted) {
      this.horsePosition.set(x, surfaceY + 0.08, z);
      this.horseYaw = this.bodyYaw;
    } else {
      this.position.set(x, surfaceY + this.eyeHeight + 0.12, z);
      // Place horse politely nearby so player always has their mount after fast-traveling!
      const hx = x + Math.cos(yaw) * 3.0;
      const hz = z - Math.sin(yaw) * 3.0;
      const hy = this._getSupportHeight(hx, hz, surfaceY + 0.6);
      this.horsePosition.set(hx, hy, hz);
      this.horseYaw = this.bodyYaw;
    }

    this._syncRigTransforms();
    this._syncCamera(1.0);
  }

  update(dt) {
    const clampedDt = Math.min(dt, 0.05);
    const prevBodyYaw = this.bodyYaw;
    const prevHorseYaw = this.horseYaw;

    if (this.isInPortraitMode()) {
      this.domElement.style.cursor = this._creatorDragging ? 'grabbing' : 'grab';
      this._lastHorizontalSpeed = 0;
      this._bodyTurnVel = 0;
      this._horseSpeed = 0;
      this._horseTurnVel = 0;
      this._isSprinting = false;
      this._onLadder = false;
      this._syncRigTransforms();
      this.horseRig?.update(clampedDt, { speed: 0, turnVel: 0, grounded: true, isCreator: true });
      const previewRide = this.cameraMode === 'shop' && this._shopPreviewMounted;
      if (previewRide) this._shopGaitPhase += clampedDt * 5.2;
      this.characterRig?.update(clampedDt, {
        isCreator: true,
        grounded: true,
        speed: previewRide ? 6.5 : 0,
        turnVel: 0,
        isMounted: previewRide,
        horseGaitPhase: this._shopGaitPhase
      });
      this._syncCamera(clampedDt);
      return;
    }

    this.domElement.style.cursor = '';

    if (this.cameraMode === 'transition' && this._transition) {
      if (this._mountAnim && this.horseRig && this.activeAction) {
      // Two-stage side-aware mount/dismount:
      // Stage A (0..0.28): step cleanly to the horse's nearest stirrup & face the saddle!
      // Stage B (0.28..1.0): hoist up & swing leg over the saddle into horseYaw (reverse on dismount).
      const ma = this._mountAnim;
      const p = THREE.MathUtils.clamp(this.activeAction.elapsed / Math.max(0.01, this.activeAction.duration), 0, 1);
      const seatPos = this.horseRig.getRiderAnchorWorldPosition(this._tmpVecD);
      const saddleOffsetZ = 0.05;
      const saddleX = this.horsePosition.x + Math.sin(this.horseYaw) * saddleOffsetZ;
      const saddleZ = this.horsePosition.z + Math.cos(this.horseYaw) * saddleOffsetZ;
      const saddleRootY = seatPos.y - this.characterRig._pelvisBaseY * 0.20;
      const seatedEyeY = this.horsePosition.y + this.horseRig.getWithersHeight() * 0.94 + this.characterHeight * 0.44;
      const sideSign = ma.mountSide === 'right' ? -1 : 1;
      const stirrupFaceYaw = this.horseYaw + sideSign * Math.PI * 0.5;

      let curX, curY, curZ, curYaw, curEyeY;
      if (ma.kind === 'mount') {
        if (p < 0.28) {
          const t1 = p / 0.28;
          const s1 = t1 * t1 * (3 - 2 * t1);
          curX = THREE.MathUtils.lerp(ma.fromX, ma.stirrupX, s1);
          curY = THREE.MathUtils.lerp(ma.fromY, ma.stirrupY, s1);
          curZ = THREE.MathUtils.lerp(ma.fromZ, ma.stirrupZ, s1);
          curYaw = ma.fromYaw + shortestAngleDelta(ma.fromYaw, stirrupFaceYaw) * s1;
          curEyeY = curY + this.eyeHeight;
        } else {
          const t2 = (p - 0.28) / 0.72;
          const s2 = t2 * t2 * (3 - 2 * t2);
          const arcLift = Math.sin(s2 * Math.PI) * 0.18 * (ma.horseHeightScale || 1.0);
          curX = THREE.MathUtils.lerp(ma.stirrupX, saddleX, s2);
          curY = THREE.MathUtils.lerp(ma.stirrupY, saddleRootY, s2) + arcLift;
          curZ = THREE.MathUtils.lerp(ma.stirrupZ, saddleZ, s2);
          curYaw = stirrupFaceYaw + shortestAngleDelta(stirrupFaceYaw, this.horseYaw) * s2;
          curEyeY = THREE.MathUtils.lerp(ma.stirrupY + this.eyeHeight, seatedEyeY, s2);
        }
        // Smoothly align camera yaw toward horse forward so 1st-person has zero snap on completion!
        const camGoal = this.horseYaw + Math.PI;
        this.yaw = ma.fromCamYaw + shortestAngleDelta(ma.fromCamYaw, camGoal) * (p * p * (3 - 2 * p));
      } else {
        // Dismount: swing smoothly down from saddle to the chosen side ground point
        const s = p * p * (3 - 2 * p);
        const arcLift = Math.sin(s * Math.PI) * 0.16 * (ma.horseHeightScale || 1.0);
        curX = THREE.MathUtils.lerp(saddleX, ma.toX, s);
        curY = THREE.MathUtils.lerp(saddleRootY, ma.toY, s) + arcLift;
        curZ = THREE.MathUtils.lerp(saddleZ, ma.toZ, s);
        curYaw = this.horseYaw + shortestAngleDelta(this.horseYaw, stirrupFaceYaw) * Math.sin(s * Math.PI * 0.65);
        curEyeY = THREE.MathUtils.lerp(seatedEyeY, ma.toY + this.eyeHeight, s);
      }

      this.characterRig.group.position.set(curX, curY, curZ);
      this.characterRig.group.rotation.y = curYaw;
      this.bodyYaw = curYaw;
      this.position.set(curX, curEyeY, curZ);
    } else if (this.activeWagon) {
        this._updateWagonDriving(clampedDt);
      } else if (this.isMounted) {
        this._updateMountedHorse(clampedDt);
      }
      if (this.horseRig) {
        this._syncHorseTransform();
        this._horseGaitPhase = this.horseRig.update(clampedDt, {
          speed: this._horseSpeed,
          turnVel: this._horseTurnVel,
          grounded: this._horseGrounded,
          verticalVel: this._horseVelY,
          isCreator: false
        });
      }
      this._updateTransition(clampedDt);
      this._bodyTurnVel = clampedDt > 0.0001 ? shortestAngleDelta(prevBodyYaw, this.bodyYaw) / clampedDt : 0;
      this.characterRig?.update(clampedDt, {
        isCreator: false,
        grounded: true,
        speed: this.activeWagon ? this.activeWagon.speed : (this.isMounted ? this._horseSpeed : 0),
        turnVel: this._bodyTurnVel,
        isMounted: this.isMounted,
        isSeatedWagon: this.activeWagon ? this.wagonSeat : null,
        isLeadingHorse: this.isLeadingHorse,
        horseGaitPhase: this._horseGaitPhase,
        lookPitch: this.pitch,
        lookYawOffset: (this.isMounted || this.activeWagon) ? this._lookYawOffset : 0
      });
      if (this.wagonManager) {
        this.wagonManager.updateAllVisuals(clampedDt, this.activeWagon);
      }
      return;
    }

    if (this.devMode) {
      this._updateDevFly(clampedDt);
    } else if (this._mountAnim) {
      // Hold player & horse still during timed mount/dismount swing
      this._lastHorizontalSpeed = 0;
      this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, 0, Math.min(1, clampedDt * 10));
    } else if (this.activeWagon) {
      this._updateWagonDriving(clampedDt);
    } else if (this.isMounted) {
      this._updateMountedHorse(clampedDt);
    } else {
      this._updateWalk(clampedDt);
      this._updateFreeHorse(clampedDt);
    }

    // Advance timed player action animations & handle sprint/aim cancel-on-danger!
    if (this.activeAction) {
      const act = this.activeAction;
      if (act.cancellable) {
        const tryingSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
          (this.keys.has('KeyW') || this.keys.has('KeyA') || this.keys.has('KeyS') || this.keys.has('KeyD'));
        if (tryingSprint || this.isWeaponAiming?.()) {
          this.cancelAction(this.isWeaponAiming?.() ? 'aim' : 'sprint');
        }
      }
      if (this.activeAction === act) {
        act.elapsed += clampedDt;
        const prog = THREE.MathUtils.clamp(act.elapsed / Math.max(0.01, act.duration), 0, 1);
        this.characterRig?.setActionPose({
          id: act.id,
          progress: prog,
          elapsed: act.elapsed,
          duration: act.duration,
          weight: 1.0,
          upperBodyOnly: act.upperBodyOnly,
          horseHeightScale: act.horseHeightScale || 1.0,
          mountSide: act.mountSide || 'left'
        });
        if (act.elapsed >= act.duration) {
          this.activeAction = null;
          this.characterRig?.setActionPose(null);
          act.onComplete?.();
        }
      }
    } else if (this.continuousAction) {
      this.characterRig?.setActionPose({
        ...this.continuousAction,
        weight: 1.0
      });
    } else {
      this.characterRig?.setActionPose(null);
    }

    // Any unattended wagons that still have momentum gently coast & drift to a natural stop!
    this._updateCoastingWagons(clampedDt);

    this._bodyTurnVel = clampedDt > 0.0001 ? shortestAngleDelta(prevBodyYaw, this.bodyYaw) / clampedDt : 0;
    this._horseTurnVel = clampedDt > 0.0001 ? shortestAngleDelta(prevHorseYaw, this.horseYaw) / clampedDt : 0;

    // Update horse rig animation FIRST so riderAnchor & bridleAnchor world positions reflect exact gait bob!
    if (this.horseRig) {
      if (!this.isMounted && !this.activeWagon && !this.isLeadingHorse && !this.horseCalling && !this.horseHitchedToWagon && !this.horseHitchedToPost && Math.abs(this._horseSpeed) < 0.12) {
        this._horseIdleSec += clampedDt;
      } else {
        this._horseIdleSec = 0;
      }
      const targetGraze = this._horseIdleSec > 4.2 ? 0.88 : 0;
      this._horseGrazingAmt = THREE.MathUtils.lerp(this._horseGrazingAmt, targetGraze, Math.min(1, clampedDt * 1.6));

      this._syncHorseTransform();
      this._horseGaitPhase = this.horseRig.update(clampedDt, {
        speed: this._horseSpeed,
        turnVel: this._horseTurnVel,
        grounded: this._horseGrounded,
        verticalVel: this._horseVelY,
        grazing: this._horseGrazingAmt,
        isCreator: false
      });
    }

    this._syncPlayerRigTransform();

    const limpVal = this.getLegImpairment ? this.getLegImpairment() : (this.hasLimp?.() ? 0.65 : 0);
    const shiverVal = this.getShiverFactor ? this.getShiverFactor() : 0;

    this.characterRig?.update(clampedDt, {
      speed: this.activeWagon ? this.activeWagon.speed : (this.isMounted ? this._horseSpeed : this._lastHorizontalSpeed),
      turnVel: this._bodyTurnVel,
      isSprinting: this._isSprinting,
      grounded: this.activeWagon ? true : (this.isMounted ? this._horseGrounded : this.grounded),
      onLadder: this._onLadder,
      isMounted: this.isMounted && !this._mountAnim,
      isSeatedWagon: this.activeWagon ? this.wagonSeat : null,
      isLeadingHorse: this.isLeadingHorse,
      horseGaitPhase: this._horseGaitPhase,
      verticalVel: this.isMounted ? this._horseVelY : this.velocity.y,
      lookPitch: this.pitch,
      lookYawOffset: (this.isMounted || this.activeWagon) ? this._lookYawOffset : 0,
      limpFactor: limpVal,
      shiverFactor: shiverVal,
      isCreator: false
    });

    // Update dynamic lead rope mesh (either player hand -> bridle while leading, OR hitching post rail -> bridle!)
    if (this.isLeadingHorse && this.characterRig && this.horseRig) {
      const handPos = this.characterRig.getRightHandWorldPosition(this._tmpVecE);
      const bridlePos = this.horseRig.getBridleAnchorWorldPosition(this._tmpVecF);
      this.leadRope.setEndpoints(handPos, bridlePos, 0.24);
    } else if (this.horseHitchedToPost && this.horseRig) {
      const post = this.horseHitchedToPost;
      const railPos = this._tmpVecE.set(post.x, post.railY ?? (post.y + 1.02), post.z);
      const bridlePos = this.horseRig.getBridleAnchorWorldPosition(this._tmpVecF);
      this.leadRope.setEndpoints(railPos, bridlePos, 0.22);
    } else {
      this.leadRope.mesh.visible = false;
    }

    // Update all wagon wheels, steering axles, harness traces & driving reins!
    if (this.wagonManager) {
      if (this.activeWagon && this.wagonSeat === 'driver' && this.characterRig && this.cameraMode !== 'first_person') {
        const lHand = this.characterRig.getLeftHandWorldPosition(this._tmpVecE);
        const rHand = this.characterRig.getRightHandWorldPosition(this._tmpVecF);
        this.wagonManager.updateAllVisuals(clampedDt, this.activeWagon, {
          driverLeftHand: lHand,
          driverRightHand: rHand
        });
      } else {
        this.wagonManager.updateAllVisuals(clampedDt, this.activeWagon);
      }
    }

    this._syncCamera(clampedDt);
  }

  _updateTransition(dt) {
    const tr = this._transition;
    tr.elapsed += dt;
    const rawT = THREE.MathUtils.clamp(tr.elapsed / tr.duration, 0, 1);
    const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

    const yawDelta = shortestAngleDelta(tr.fromBodyYaw, tr.toBodyYaw);
    this.bodyYaw = tr.fromBodyYaw + yawDelta * ease;
    this._syncRigTransforms();

    const offsetFactor = THREE.MathUtils.lerp(tr.fromOffsetFactor, tr.toOffsetFactor, ease);
    if (offsetFactor > 0.002) {
      this._applyCreatorViewOffset(offsetFactor);
    } else {
      this.camera.clearViewOffset();
    }

    const destPos = this._tmpVecA;
    const destQuat = this._tmpQuatA;
    this._computeGameplayCameraPose(tr.targetMode, destPos, destQuat, 1.0);

    this.camera.position.lerpVectors(tr.fromPos, destPos, ease);
    this.camera.quaternion.slerpQuaternions(tr.fromQuat, destQuat, ease);

    if (tr.targetMode === 'first_person' && rawT >= 0.80) {
      this.characterRig?.setFirstPersonHidden(true);
    } else {
      this.characterRig?.setFirstPersonHidden(false);
    }

    if (rawT >= 1.0) {
      this.cameraMode = tr.targetMode;
      this._transition = null;
      this.camera.clearViewOffset();
      this.characterRig?.setFirstPersonHidden(this.cameraMode === 'first_person');
      this._syncCamera(1.0);
      this.onCameraModeChange?.(this.cameraMode, { transitioning: false });
    }
  }

  _updateDevFly(dt) {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();

    const move = new THREE.Vector3();
    if (this.keys.has('KeyW')) move.add(forward);
    if (this.keys.has('KeyS')) move.sub(forward);
    if (this.keys.has('KeyD')) move.add(right);
    if (this.keys.has('KeyA')) move.sub(right);
    if (this.keys.has('Space') || this.keys.has('KeyE')) move.y += 1;
    if (this.keys.has('ControlLeft') || this.keys.has('KeyQ')) move.y -= 1;

    if (move.lengthSq() > 0) {
      move.normalize();
      const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 3.0 : 1.0;
      this.position.addScaledVector(move, this.flySpeed * boost * dt);
    }
    this._lastHorizontalSpeed = 0;
  }

  /**
   * Horseback riding physics:
   * - 5 Gaits + Reverse via E (step up) / Q (step down), W (walk-only override, stops on release)
   * - A / D steers horse yaw directly while mouse free-looks independently (clamped to realistic head turn!)
   */
  _updateMountedHorse(dt) {
    const prevX = this.horsePosition.x;
    const prevZ = this.horsePosition.z;

    // Sync horse max stamina from breed/traits (in case player changed breed in Creator or switched mounts)
    const desiredMaxStam = this.horseRig?.traits?.maxStamina || 100;
    if (Math.abs(desiredMaxStam - this.horseMaxStamina) > 0.5) {
      const ratio = this.horseMaxStamina > 0 ? this.horseStamina / this.horseMaxStamina : 1;
      this.horseMaxStamina = desiredMaxStam;
      this.horseStamina = THREE.MathUtils.clamp(ratio * desiredMaxStam, 0, desiredMaxStam);
    }

    const maxGaitCap = this._horseExhausted ? 2 : 4;
    const gaitIdx = this._getEffectiveGaitIndex(maxGaitCap);
    const gait = getHorseGaitByIndex(gaitIdx);
    this._isSprinting = gaitIdx >= 3;

    // Live horse stamina drain (Canter/Gallop) and recovery (Standstill/Walk/Trot)
    if (gaitIdx >= 4) {
      this.horseStamina = Math.max(0, this.horseStamina - 8.5 * dt);
    } else if (gaitIdx === 3) {
      this.horseStamina = Math.max(0, this.horseStamina - 3.2 * dt);
    } else if (gaitIdx === 2) {
      this.horseStamina = Math.min(this.horseMaxStamina, this.horseStamina + 2.8 * dt);
    } else if (gaitIdx === 1 || gaitIdx === -1) {
      this.horseStamina = Math.min(this.horseMaxStamina, this.horseStamina + 7.5 * dt);
    } else {
      this.horseStamina = Math.min(this.horseMaxStamina, this.horseStamina + 14.0 * dt);
    }
    if (this.horseStamina <= 1) {
      this._horseExhausted = true;
      if (this.gaitCruiseIndex > 2) this.gaitCruiseIndex = 2;
    } else if (this._horseExhausted && this.horseStamina >= this.horseMaxStamina * 0.22) {
      this._horseExhausted = false;
    }

    const horseSpeedMult = this.horseRig?.traits?.speedMult || 1.0;
    let targetSpeed = gait.speed * horseSpeedMult;

    // Optional Mounted Auto-Follow Caravan (press [Y]; manual A/D/W/S overrides seamlessly!)
    const manualSteer = this.keys.has('KeyA') || this.keys.has('KeyD') || this.keys.has('KeyW') || this.keys.has('KeyS');
    const followGrp = this.horseFollowCaravan ? this.getCaravanToFollow?.() : null;
    if (followGrp && !manualSteer && this.gaitCruiseIndex === 0) {
      const fx = followGrp.x - followGrp.dirX * 5.2 - followGrp.dirZ * 2.8;
      const fz = followGrp.z - followGrp.dirZ * 5.2 + followGrp.dirX * 2.8;
      const fdx = fx - this.horsePosition.x;
      const fdz = fz - this.horsePosition.z;
      const fdist = Math.hypot(fdx, fdz);
      if (fdist > 1.8) {
        const wantYaw = Math.atan2(fdx, fdz);
        const dYaw = shortestAngleDelta(this.horseYaw, wantYaw);
        this.horseYaw += dYaw * Math.min(1, dt * 4.2);
        targetSpeed = Math.min(10.5 * horseSpeedMult, Math.max(followGrp.speed || 2.8, fdist * 1.4));
      } else {
        targetSpeed = followGrp.speed || 0;
      }
    }
    const accelRate = Math.abs(targetSpeed) > Math.abs(this._horseSpeed) ? 5.2 : 7.5;
    this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, targetSpeed, Math.min(1, dt * accelRate));
    if (Math.abs(targetSpeed) < 0.01 && Math.abs(this._horseSpeed) < 0.05) {
      this._horseSpeed = 0;
    }

    // Explicit A / D steering so mouse stays completely free for looking & shooting sideways!
    let steerInput = 0;
    if (this.keys.has('KeyA')) steerInput += 1;
    if (this.keys.has('KeyD')) steerInput -= 1;
    if (steerInput !== 0) {
      const steerSign = this._horseSpeed < -0.15 ? -1 : 1;
      const deltaYaw = steerInput * steerSign * gait.turnRate * dt;
      this.horseYaw += deltaYaw;
      // Rotate camera gently with the horse so player's relative look angle is preserved!
      this.yaw += deltaYaw;
    }
    this._clampMountedLookYaw();

    if (Math.abs(this._horseSpeed) > 0.06) {
      const dirX = Math.sin(this.horseYaw);
      const dirZ = Math.cos(this.horseYaw);
      const stepX = dirX * this._horseSpeed * dt;
      const stepZ = dirZ * this._horseSpeed * dt;
      const horseRad = 0.56;
      const eyeRefY = this.horsePosition.y + 1.65;

      const tryX = this.horsePosition.x + stepX;
      if (!this._collidesHorizontal(tryX, eyeRefY, this.horsePosition.z, horseRad, this.horsePosition.x, this.horsePosition.z)) {
        this.horsePosition.x = tryX;
      }
      const tryZ = this.horsePosition.z + stepZ;
      if (!this._collidesHorizontal(this.horsePosition.x, eyeRefY, tryZ, horseRad, this.horsePosition.x, this.horsePosition.z)) {
        this.horsePosition.z = tryZ;
      }
    }

    // River current pushes mounted horses downstream in deep flowing channels (resisted better than on foot)
    this._applyRiverCurrent(this.horsePosition, this.horsePosition.y, dt, {
      resistance: 0.58,
      radius: 0.56,
      eyeOffset: 1.65
    });

    const actualDist = Math.hypot(this.horsePosition.x - prevX, this.horsePosition.z - prevZ);
    const actualSpeed = dt > 0.0001 ? actualDist / dt : 0;
    if (actualSpeed < Math.abs(this._horseSpeed) * 0.45 && Math.abs(targetSpeed) > 0.2) {
      this._horseSpeed = Math.sign(this._horseSpeed) * actualSpeed;
    }

    // Horse Jump & Gravity
    if (this._horseGrounded && this.keys.has('Space')) {
      this._horseVelY = HORSE_STANDARD_STATS.jumpSpeed;
      this._horseGrounded = false;
    }
    this._horseVelY -= this.gravity * dt;
    this.horsePosition.y += this._horseVelY * dt;

    const supportY = this._getSupportHeight(this.horsePosition.x, this.horsePosition.z, this.horsePosition.y + 0.15);
    if (this.horsePosition.y <= supportY + 0.02 && this._horseVelY <= 0) {
      this.horsePosition.y = supportY;
      this._horseVelY = 0;
      this._horseGrounded = true;
    } else if (this._horseGrounded && Math.abs(supportY - this.horsePosition.y) <= 0.85) {
      this.horsePosition.y = supportY;
      this._horseVelY = 0;
    } else {
      this._horseGrounded = false;
    }

    // Rider body stays aligned with saddle
    this.bodyYaw = this.horseYaw;
    this._lastHorizontalSpeed = Math.abs(this._horseSpeed);
  }

  _syncHitchedHorseToWagon(wagon, slotIndex) {
    if (!wagon || !this.horseRig) return;
    const slotWorld = wagon.getSlotWorldPosition(slotIndex, this._tmpVecE);
    const hy = this._getSupportHeight(slotWorld.x, slotWorld.z, wagon.position.y + 0.65);
    this.horsePosition.set(slotWorld.x, hy, slotWorld.z);
    // Horse faces slightly into the turn along the pivoted front steering axle!
    this.horseYaw = wagon.yaw + wagon.steerAngle * 0.85;
    this._horseGrounded = true;
    this._horseVelY = 0;
  }

  /**
   * Interactable Wagon Driving & Passenger physics:
   * Uses the same 5-gait E/Q/W + A/D steering + clamped mouse free-look as horseback riding!
   */
  _updateWagonDriving(dt) {
    const w = this.activeWagon;
    if (!w) return;

    // When riding as a passenger inside an NPC-driven Caravan Wagon, let NpcHydrator move the wagon!
    if (w._isNpcCaravan && this.wagonSeat === 'passenger') {
      this._clampMountedLookYaw();
      this.bodyYaw = w.yaw;
      this._lastHorizontalSpeed = Math.abs(w.speed || 0);
      return;
    }

    const hitchedCount = w._isNpcCaravan ? w.spec.requiredHorses : w.getHitchedCount();
    const req = w.spec.requiredHorses;
    let targetSpeed = 0;
    let steerInput = 0;

    if (this.wagonSeat === 'driver' && hitchedCount > 0) {
      const underPowered = hitchedCount < req;
      const maxAllowed = underPowered ? Math.min(2, w.spec.maxGait) : w.spec.maxGait;
      const gaitIdx = this._getEffectiveGaitIndex(maxAllowed);
      const gait = getHorseGaitByIndex(gaitIdx);
      const pullRatio = underPowered ? 0.56 : 1.0;
      // Wagon moves at the speed of its slowest hitched horse!
      let slowestMult = 1.0;
      for (let hi = 0; hi < w.hitchedHorses.length; hi++) {
        const hm = w.hitchedHorses[hi]?.rig?.traits?.speedMult;
        if (hm && hm < slowestMult) slowestMult = hm;
      }
      targetSpeed = gait.speed * w.spec.speedScale * pullRatio * slowestMult;

      if (this.keys.has('KeyA')) steerInput += 1;
      if (this.keys.has('KeyD')) steerInput -= 1;
    }

    // Smooth heavy wagon momentum
    const accelRate = Math.abs(targetSpeed) > Math.abs(w.speed) ? 2.8 : 4.6;
    w.speed = THREE.MathUtils.lerp(w.speed, targetSpeed, Math.min(1, dt * accelRate));
    if (Math.abs(targetSpeed) < 0.01 && Math.abs(w.speed) < 0.05) {
      w.speed = 0;
    }

    // Front axle visually turns with A/D steering!
    const targetSteerAngle = steerInput * 0.42;
    w.steerAngle = THREE.MathUtils.lerp(w.steerAngle, targetSteerAngle, Math.min(1, dt * 6.5));

    // Wagons turn naturally when moving (or pivot slowly if hitched & turning sharply)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(w.speed) / 3.4, 0, 1.0);
    if (Math.abs(w.steerAngle) > 0.01 && speedFactor > 0.04) {
      const dirSign = w.speed < -0.05 ? -1 : 1;
      const deltaYaw = w.steerAngle * dirSign * 1.65 * w.spec.turnRateScale * speedFactor * dt;
      w.yaw += deltaYaw;
      this.yaw += deltaYaw;
    }
    this._clampMountedLookYaw();

    // Advance wagon along heading with horizontal obstacle checking
    if (Math.abs(w.speed) > 0.04) {
      const stepX = Math.sin(w.yaw) * w.speed * dt;
      const stepZ = Math.cos(w.yaw) * w.speed * dt;
      const checkRad = Math.max(w.spec.colliderHalfX, 0.95);
      const eyeRefY = w.position.y + 1.65;

      const tryX = w.position.x + stepX;
      if (!this._collidesHorizontal(tryX, eyeRefY, w.position.z, checkRad, w.position.x, w.position.z, w)) {
        w.position.x = tryX;
      } else {
        w.speed *= 0.25;
      }
      const tryZ = w.position.z + stepZ;
      if (!this._collidesHorizontal(w.position.x, eyeRefY, tryZ, checkRad, w.position.x, w.position.z, w)) {
        w.position.z = tryZ;
      } else {
        w.speed *= 0.25;
      }
    }

    // River current gently nudges wagons downstream when fording deep rivers (zero effect on bridges!)
    this._applyRiverCurrent(w.position, w.position.y, dt, {
      resistance: 0.34,
      radius: Math.max(w.spec.colliderHalfX, 0.95),
      eyeOffset: 1.65,
      ignoreWagon: w
    });

    // Align wagon pitch, roll & height smoothly to terrain/cobblestones
    this.wagonManager?.alignWagonToGround(w, (x, z, refY) => this._getSupportHeight(x, z, refY), Math.min(1, dt * 10));

    // Sync wagon group transform IMMEDIATELY so hitched horse & seated player read current-frame world anchors (zero 1-frame lag!)
    w.group.position.copy(w.position);
    w.group.rotation.set(w.pitch, w.yaw, w.roll, 'YXZ');
    w.frontAxlePivot.rotation.y = w.steerAngle;
    w.group.updateMatrixWorld(true);

    // Keep player's hitched horse synced cleanly to its harness slot & animating at wagon speed!
    if (this.horseHitchedToWagon === w && this.horseHitchSlot >= 0) {
      this._syncHitchedHorseToWagon(w, this.horseHitchSlot);
      this._horseSpeed = w.speed;
    } else if (this.horseHitchedToWagon) {
      this._syncHitchedHorseToWagon(this.horseHitchedToWagon, this.horseHitchSlot);
      this._horseSpeed = 0;
    } else {
      this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, 0, Math.min(1, dt * 8));
    }

    this.bodyYaw = w.yaw;
    this._lastHorizontalSpeed = Math.abs(w.speed);
  }

  /**
   * Smoothly coasts unattended wagons (and their hitched horse) to a natural stop after the driver exits (X).
   */
  _updateCoastingWagons(dt) {
    if (!this.wagonManager) return;
    const wagons = this.wagonManager.wagons;
    for (let i = 0; i < wagons.length; i++) {
      const w = wagons[i];
      if (w === this.activeWagon) continue;
      if (Math.abs(w.speed) <= 0.03) {
        w.speed = 0;
        continue;
      }

      // Gentle rolling friction so wagon & horse drift naturally to a halt
      w.speed = THREE.MathUtils.lerp(w.speed, 0, Math.min(1, dt * 1.45));
      if (Math.abs(w.speed) < 0.04) w.speed = 0;
      w.steerAngle = THREE.MathUtils.lerp(w.steerAngle, 0, Math.min(1, dt * 2.5));

      const speedFactor = THREE.MathUtils.clamp(Math.abs(w.speed) / 3.4, 0, 1.0);
      if (Math.abs(w.steerAngle) > 0.005 && speedFactor > 0.04) {
        const dirSign = w.speed < -0.05 ? -1 : 1;
        w.yaw += w.steerAngle * dirSign * 1.65 * w.spec.turnRateScale * speedFactor * dt;
      }

      if (Math.abs(w.speed) > 0.03) {
        const stepX = Math.sin(w.yaw) * w.speed * dt;
        const stepZ = Math.cos(w.yaw) * w.speed * dt;
        const checkRad = Math.max(w.spec.colliderHalfX, 0.95);
        const eyeRefY = w.position.y + 1.65;

        const tryX = w.position.x + stepX;
        if (!this._collidesHorizontal(tryX, eyeRefY, w.position.z, checkRad, w.position.x, w.position.z, w)) {
          w.position.x = tryX;
        } else {
          w.speed *= 0.2;
        }
        const tryZ = w.position.z + stepZ;
        if (!this._collidesHorizontal(w.position.x, eyeRefY, tryZ, checkRad, w.position.x, w.position.z, w)) {
          w.position.z = tryZ;
        } else {
          w.speed *= 0.2;
        }
      }

      this.wagonManager.alignWagonToGround(w, (x, z, refY) => this._getSupportHeight(x, z, refY), Math.min(1, dt * 10));
      w.group.position.copy(w.position);
      w.group.rotation.set(w.pitch, w.yaw, w.roll, 'YXZ');
      w.frontAxlePivot.rotation.y = w.steerAngle;
      w.group.updateMatrixWorld(true);

      if (this.horseHitchedToWagon === w && this.horseHitchSlot >= 0) {
        this._syncHitchedHorseToWagon(w, this.horseHitchSlot);
        this._horseSpeed = w.speed;
      }
    }
  }

  /**
   * Unmounted horse behavior:
   * - Hitched to a wagon: stands patiently in its harness slot
   * - Being led on foot (R): follows smoothly behind/beside the player on a visible lead rope
   * - Whistled (G): trots over smoothly
   * - Free: stands patiently
   */
  _updateFreeHorse(dt) {
    if (!this.horseRig) return;

    // Unmounted Horse Follow Caravan (works while riding inside a caravan wagon or walking on foot!)
    if (this.horseFollowCaravan && !this.isMounted && !this.isLeadingHorse && !this.horseHitchedToWagon) {
      const grp = this.getCaravanToFollow?.();
      if (grp) {
        const fx = grp.x - grp.dirX * 5.8 - grp.dirZ * 2.8;
        const fz = grp.z - grp.dirZ * 5.8 + grp.dirX * 2.8;
        const dx = fx - this.horsePosition.x;
        const dz = fz - this.horsePosition.z;
        const dist = Math.hypot(dx, dz);
        const hMult = this.horseRig?.traits?.speedMult || 1.0;
        let targetSpd = 0;
        if (dist > 2.2) {
          const wantYaw = Math.atan2(dx, dz);
          this.horseYaw += shortestAngleDelta(this.horseYaw, wantYaw) * Math.min(1, dt * 4.8);
          targetSpd = Math.min(12.5 * hMult, Math.max(grp.speed || 2.8, (dist - 1.5) * 2.1));
        }
        this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, targetSpd, Math.min(1, dt * 6.0));
        if (this._horseSpeed > 0.05) {
          this.horsePosition.x += Math.sin(this.horseYaw) * this._horseSpeed * dt;
          this.horsePosition.z += Math.cos(this.horseYaw) * this._horseSpeed * dt;
        }
        const sy = this._getSupportHeight(this.horsePosition.x, this.horsePosition.z, this.horsePosition.y + 0.65);
        this.horsePosition.y = THREE.MathUtils.lerp(this.horsePosition.y, sy, Math.min(1, dt * 12));
        this._horseGrounded = true;
        return;
      }
    }

    if (this.horseHitchedToWagon && this.horseHitchSlot >= 0) {
      this._syncHitchedHorseToWagon(this.horseHitchedToWagon, this.horseHitchSlot);
      this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, 0, Math.min(1, dt * 8));
      return;
    }

    if (this.isLeadingHorse) {
      // Target point ~1.75m behind/beside the player's right shoulder
      const desiredX = this.position.x - Math.sin(this.bodyYaw) * 1.45 + Math.cos(this.bodyYaw) * 0.72;
      const desiredZ = this.position.z - Math.cos(this.bodyYaw) * 1.45 - Math.sin(this.bodyYaw) * 0.72;
      const dx = desiredX - this.horsePosition.x;
      const dz = desiredZ - this.horsePosition.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 6.5) {
        // Rope pulled too far (e.g., player jumped off a ledge) -> release cleanly
        this.stopLeadingHorse();
      } else if (dist > 0.55) {
        const desiredYaw = Math.atan2(dx, dz);
        this.horseYaw += shortestAngleDelta(this.horseYaw, desiredYaw) * Math.min(1, dt * 6.5);
        const leadSpd = THREE.MathUtils.clamp((dist - 0.40) * 2.8, 1.4, 6.2);
        this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, leadSpd, Math.min(1, dt * 7.0));
        const nx = this.horsePosition.x + Math.sin(this.horseYaw) * this._horseSpeed * dt;
        const nz = this.horsePosition.z + Math.cos(this.horseYaw) * this._horseSpeed * dt;
        const eyeRefY = this.horsePosition.y + 1.65;
        if (!this._collidesHorizontal(nx, eyeRefY, this.horsePosition.z, 0.50, this.horsePosition.x, this.horsePosition.z)) {
          this.horsePosition.x = nx;
        }
        if (!this._collidesHorizontal(this.horsePosition.x, eyeRefY, nz, 0.50, this.horsePosition.x, this.horsePosition.z)) {
          this.horsePosition.z = nz;
        }
      } else {
        this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, 0, Math.min(1, dt * 9.0));
      }
    } else if (this.horseCalling) {
      const dx = this.position.x - this.horsePosition.x;
      const dz = this.position.z - this.horsePosition.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 2.4) {
        this.horseCalling = false;
        this._horseSpeed = 0;
      } else {
        const desiredYaw = Math.atan2(dx, dz);
        this.horseYaw += shortestAngleDelta(this.horseYaw, desiredYaw) * Math.min(1, dt * 6.5);
        const trotSpd = dist > 10 ? 9.5 : 5.4;
        this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, trotSpd, Math.min(1, dt * 5));
        const nx = this.horsePosition.x + Math.sin(this.horseYaw) * this._horseSpeed * dt;
        const nz = this.horsePosition.z + Math.cos(this.horseYaw) * this._horseSpeed * dt;
        const eyeRefY = this.horsePosition.y + 1.65;
        if (!this._collidesHorizontal(nx, eyeRefY, this.horsePosition.z, 0.52, this.horsePosition.x, this.horsePosition.z)) {
          this.horsePosition.x = nx;
        }
        if (!this._collidesHorizontal(this.horsePosition.x, eyeRefY, nz, 0.52, this.horsePosition.x, this.horsePosition.z)) {
          this.horsePosition.z = nz;
        }
      }
    } else {
      this._horseSpeed = THREE.MathUtils.lerp(this._horseSpeed, 0, Math.min(1, dt * 8));
    }

    const supportY = this._getSupportHeight(this.horsePosition.x, this.horsePosition.z, this.horsePosition.y + 0.35);
    this.horsePosition.y = THREE.MathUtils.lerp(this.horsePosition.y, supportY, Math.min(1, dt * 12));
    this._horseGrounded = true;
    this._horseVelY = 0;
  }

  /**
   * Returns the highest bridge deck / approach ramp Y at (x, z), or null if not over a bridge.
   * Used so NPCs, horses, and caravan wagons NEVER fall through bridges over deep riverbeds!
   */
  _gridKey(cx, cz) {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  _syncColliderGrid() {
    const list = this.colliders;
    const len = list.length;
    if (len === this._indexedColliderCount) return;
    if (len < this._indexedColliderCount) {
      this._colliderGrid.clear();
      this._indexedColliderCount = 0;
    }
    const inv = 1 / this._gridCellSize;
    for (let i = this._indexedColliderCount; i < len; i++) {
      const b = list[i];
      const minCx = Math.floor(b.min.x * inv);
      const maxCx = Math.floor(b.max.x * inv);
      const minCz = Math.floor(b.min.z * inv);
      const maxCz = Math.floor(b.max.z * inv);
      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const key = this._gridKey(cx, cz);
          let bucket = this._colliderGrid.get(key);
          if (!bucket) {
            bucket = [];
            this._colliderGrid.set(key, bucket);
          }
          bucket.push(b);
        }
      }
    }
    this._indexedColliderCount = len;
  }

  _syncSurfaceGrid() {
    const list = this.walkableSurfaces;
    const len = list.length;
    if (len === this._indexedSurfaceCount) return;
    if (len < this._indexedSurfaceCount) {
      this._surfaceGrid.clear();
      this._indexedSurfaceCount = 0;
    }
    const inv = 1 / this._gridCellSize;
    for (let i = this._indexedSurfaceCount; i < len; i++) {
      const s = list[i];
      let minX, maxX, minZ, maxZ;
      if (s.type === 'flat') {
        minX = s.minX;
        maxX = s.maxX;
        minZ = s.minZ;
        maxZ = s.maxZ;
      } else if (s.type === 'ramp') {
        const pad = (s.halfWidth || 2) + 0.6;
        minX = Math.min(s.p0.x, s.p1.x) - pad;
        maxX = Math.max(s.p0.x, s.p1.x) + pad;
        minZ = Math.min(s.p0.z, s.p1.z) - pad;
        maxZ = Math.max(s.p0.z, s.p1.z) + pad;
      } else {
        continue;
      }
      const minCx = Math.floor(minX * inv);
      const maxCx = Math.floor(maxX * inv);
      const minCz = Math.floor(minZ * inv);
      const maxCz = Math.floor(maxZ * inv);
      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const key = this._gridKey(cx, cz);
          let bucket = this._surfaceGrid.get(key);
          if (!bucket) {
            bucket = [];
            this._surfaceGrid.set(key, bucket);
          }
          bucket.push(s);
        }
      }
    }
    this._indexedSurfaceCount = len;
  }

  _getBridgeSurfaceHeight(x, z) {
    this._syncSurfaceGrid();
    const inv = 1 / this._gridCellSize;
    const bucket = this._surfaceGrid.get(this._gridKey(Math.floor(x * inv), Math.floor(z * inv)));
    if (!bucket) return null;
    let bestY = null;
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i];
      if (!s.isBridge) continue;
      if (s.type === 'flat') {
        if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
          if (bestY === null || s.y > bestY) bestY = s.y;
        }
      } else if (s.type === 'ramp') {
        const dx = x - s.p0.x;
        const dz = z - s.p0.z;
        const along = dx * s.dir.x + dz * s.dir.z;
        if (along >= -0.35 && along <= s.length + 0.35) {
          const across = Math.abs(dx * s.perp.x + dz * s.perp.z);
          if (across <= s.halfWidth) {
            const t = THREE.MathUtils.clamp(along / s.length, 0, 1);
            const rampY = THREE.MathUtils.lerp(s.p0.y, s.p1.y, t);
            if (bestY === null || rampY > bestY) bestY = rampY;
          }
        }
      }
    }
    return bestY;
  }

  /**
   * Applies simple downstream river current displacement when wading/fording in a flowing river.
   * Scales with river flow speed, water depth above feet, and mid-channel vs bank position.
   * Automatically skipped when standing on a bridge deck!
   */
  _applyRiverCurrent(posVec, feetY, dt, {
    resistance = 1.0,
    radius = this.playerRadius,
    eyeOffset = this.eyeHeight,
    ignoreWagon = this.activeWagon
  } = {}) {
    if (dt <= 0) return 0;
    const bridgeY = this._getBridgeSurfaceHeight(posVec.x, posVec.z);
    if (bridgeY !== null && feetY >= bridgeY - 0.65) return 0;

    const riv = getMacroWorld().queryRiver(posVec.x, posVec.z);
    if (!riv || riv.inLake || riv.dist > riv.halfWidth * 1.04) return 0;

    const waterDepth = riv.waterY - feetY;
    if (waterDepth <= 0.22) return 0;

    const depthFrac = THREE.MathUtils.clamp((waterDepth - 0.22) / 1.15, 0, 1);
    const bankFade = 1.0 - THREE.MathUtils.smoothstep(riv.dist, riv.halfWidth * 0.55, riv.halfWidth * 1.04);
    const driftSpeed = (riv.speed || 1.0) * 1.35 * depthFrac * bankFade * resistance;
    if (driftSpeed <= 0.02) return 0;

    const pushX = (riv.flowDirX || 0) * driftSpeed * dt;
    const pushZ = (riv.flowDirZ || 0) * driftSpeed * dt;
    const eyeRefY = feetY + eyeOffset;

    const tryX = posVec.x + pushX;
    if (!this._collidesHorizontal(tryX, eyeRefY, posVec.z, radius, posVec.x, posVec.z, ignoreWagon)) {
      posVec.x = tryX;
    }
    const tryZ = posVec.z + pushZ;
    if (!this._collidesHorizontal(posVec.x, eyeRefY, tryZ, radius, posVec.x, posVec.z, ignoreWagon)) {
      posVec.z = tryZ;
    }
    return depthFrac;
  }

  _getSupportHeight(x, z, currentFeetY) {
    let bestY = getTerrainHeight(x, z);
    const maxStepY = currentFeetY + this.stepUpHeight;
    const inv = 1 / this._gridCellSize;

    this._syncSurfaceGrid();
    const surfBucket = this._surfaceGrid.get(this._gridKey(Math.floor(x * inv), Math.floor(z * inv)));
    if (surfBucket) {
      for (let i = 0; i < surfBucket.length; i++) {
        const s = surfBucket[i];
        if (s.type === 'flat') {
          if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
            if (s.y <= maxStepY && s.y > bestY) {
              bestY = s.y;
            }
          }
        } else if (s.type === 'ramp') {
          const dx = x - s.p0.x;
          const dz = z - s.p0.z;
          const along = dx * s.dir.x + dz * s.dir.z;
          if (along >= -0.25 && along <= s.length + 0.25) {
            const across = Math.abs(dx * s.perp.x + dz * s.perp.z);
            if (across <= s.halfWidth) {
              const t = THREE.MathUtils.clamp(along / s.length, 0, 1);
              const rampY = THREE.MathUtils.lerp(s.p0.y, s.p1.y, t);
              if (rampY <= maxStepY && rampY > bestY) {
                bestY = rampY;
              }
            }
          }
        }
      }
    }

    const r = this.playerRadius * 0.85;
    const scanBoxes = (list) => {
      for (let i = 0; i < list.length; i++) {
        const box = list[i];
        if (x + r > box.min.x && x - r < box.max.x && z + r > box.min.z && z - r < box.max.z) {
          if (box.max.y <= maxStepY && box.max.y > bestY) {
            bestY = box.max.y;
          }
        }
      }
    };
    this._syncColliderGrid();
    const minCx = Math.floor((x - r) * inv);
    const maxCx = Math.floor((x + r) * inv);
    const minCz = Math.floor((z - r) * inv);
    const maxCz = Math.floor((z + r) * inv);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this._colliderGrid.get(this._gridKey(cx, cz));
        if (bucket) scanBoxes(bucket);
      }
    }
    if (this.dynamicColliderFn) {
      scanBoxes(this.dynamicColliderFn(x, z, this._dynamicBuffer));
    }

    return bestY;
  }

  _findActiveLadder() {
    const feetY = this.position.y - this.eyeHeight;
    for (const l of this.ladders) {
      const d = Math.hypot(this.position.x - l.x, this.position.z - l.z);
      if (d <= l.radius && feetY >= l.bottomY - 0.35 && feetY <= l.topY + 0.35) {
        return l;
      }
    }
    return null;
  }

  _updateWalk(dt) {
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this._onLadder = false;

    const ladder = this._findActiveLadder();
    if (ladder) {
      const climbSpeed = 3.4;
      const feetY = this.position.y - this.eyeHeight;
      if (this.keys.has('KeyW') || this.keys.has('Space')) {
        if (feetY < ladder.topY + 0.05) {
          this.position.y = Math.min(ladder.topY + this.eyeHeight + 0.06, this.position.y + climbSpeed * dt);
          this.velocity.y = 0;
          this.grounded = true;
          this._onLadder = true;
          this._lastHorizontalSpeed = 0;
          if (this.position.y - this.eyeHeight >= ladder.topY - 0.05) {
            this.position.x -= ladder.climbSide.x * 1.4 * dt;
            this.position.z -= ladder.climbSide.z * 1.4 * dt;
          }
          return;
        }
      } else if (this.keys.has('KeyS')) {
        if (feetY > ladder.bottomY + 0.05) {
          this.position.y = Math.max(ladder.bottomY + this.eyeHeight, this.position.y - climbSpeed * dt);
          this.velocity.y = 0;
          this.grounded = true;
          this._onLadder = true;
          this._lastHorizontalSpeed = 0;
          return;
        }
      }
    }

    const move = new THREE.Vector3();
    if (this.keys.has('KeyW')) move.add(forward);
    if (this.keys.has('KeyS')) move.sub(forward);
    if (this.keys.has('KeyD')) move.add(right);
    if (this.keys.has('KeyA')) move.sub(right);

    const prevX = this.position.x;
    const prevZ = this.position.z;
    const hasStamina = this.getStaminaRatio ? this.getStaminaRatio() > 0.04 : true;
    const legImpair = this.getLegImpairment ? this.getLegImpairment() : (this.hasLimp?.() ? 0.65 : 0);
    const isLimping = legImpair > 0.35;
    this._isSprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && hasStamina && !isLimping;

    // Gentle wading drag + downstream river current displacement when standing in flowing river water
    const curFeetY = this.position.y - this.eyeHeight;
    const riverDepthFrac = this._applyRiverCurrent(this.position, curFeetY, dt, {
      resistance: 1.0,
      radius: this.playerRadius,
      eyeOffset: this.eyeHeight
    });

    if (move.lengthSq() > 0 && !this.isGameplayBlocked?.() && !this.isMovementLockedByAction()) {
      move.normalize();
      const actionSlowMult = this.activeAction?.slowWalk ? 0.48 : 1.0;
      const legSpeedMult = 1.0 - legImpair * 0.44;
      const baseSpeed = (this._isSprinting && !this.activeAction?.slowWalk)
        ? this.sprintSpeed * (1.0 - legImpair * 0.3)
        : this.walkSpeed * legSpeedMult * actionSlowMult;
      const wadeMult = 1.0 - riverDepthFrac * 0.32;
      const speed = (this.isLeadingHorse ? Math.min(baseSpeed, 4.9) : baseSpeed) * wadeMult;
      const stepX = move.x * speed * dt;
      const stepZ = move.z * speed * dt;

      const tryX = this.position.x + stepX;
      if (!this._collidesHorizontal(tryX, this.position.y, this.position.z)) {
        this.position.x = tryX;
      }
      const tryZ = this.position.z + stepZ;
      if (!this._collidesHorizontal(this.position.x, this.position.y, tryZ)) {
        this.position.z = tryZ;
      }

      const targetBodyYaw = this.isWeaponAiming?.() ? (this.yaw + Math.PI) : Math.atan2(move.x, move.z);
      const turnRate = Math.min(1, dt * (this.isWeaponAiming?.() ? 18.0 : 11.0));
      this.bodyYaw += shortestAngleDelta(this.bodyYaw, targetBodyYaw) * turnRate;
    } else if (this.cameraMode === 'first_person' || this.isWeaponAiming?.()) {
      this.bodyYaw = this.yaw + Math.PI;
    }

    const movedDist = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    this._lastHorizontalSpeed = dt > 0.0001 ? movedDist / dt : 0;

    if (this.grounded && this.keys.has('Space')) {
      this.velocity.y = this.jumpSpeed;
      this.grounded = false;
    }
    this.velocity.y -= this.gravity * dt;
    this.position.y += this.velocity.y * dt;

    const feetY = this.position.y - this.eyeHeight;
    const supportY = this._getSupportHeight(this.position.x, this.position.z, feetY);
    const targetEyeY = supportY + this.eyeHeight;

    if (this.position.y <= targetEyeY + 0.02 && this.velocity.y <= 0) {
      const impactSpeed = !this.grounded ? -this.velocity.y : 0;
      this.position.y = targetEyeY;
      this.velocity.y = 0;
      this.grounded = true;
      if (impactSpeed > 10.5) {
        this.onFallImpact?.(impactSpeed);
      }
    } else if (this.grounded && Math.abs(targetEyeY - this.position.y) <= this.stepUpHeight) {
      this.position.y = targetEyeY;
      this.velocity.y = 0;
    } else {
      this.grounded = false;
    }
  }

  _collidesHorizontal(x, y, z, r = this.playerRadius, curX = this.position.x, curZ = this.position.z, ignoreWagon = this.activeWagon) {
    const feetY = y - this.eyeHeight + 0.32;
    const headY = y + 0.12;

    const checkList = (list) => {
      for (let i = 0; i < list.length; i++) {
        const box = list[i];
        if (
          x + r > box.min.x &&
          x - r < box.max.x &&
          z + r > box.min.z &&
          z - r < box.max.z &&
          headY > box.min.y &&
          feetY < box.max.y
        ) {
          const alreadyInside =
            curX + r > box.min.x &&
            curX - r < box.max.x &&
            curZ + r > box.min.z &&
            curZ - r < box.max.z;
          if (alreadyInside) {
            const cx = (box.min.x + box.max.x) * 0.5;
            const cz = (box.min.z + box.max.z) * 0.5;
            const oldDistSq = (curX - cx) * (curX - cx) + (curZ - cz) * (curZ - cz);
            const newDistSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
            if (newDistSq > oldDistSq) continue;
          }
          return true;
        }
      }
      return false;
    };

    this._syncColliderGrid();
    const inv = 1 / this._gridCellSize;
    const minCx = Math.floor((x - r) * inv);
    const maxCx = Math.floor((x + r) * inv);
    const minCz = Math.floor((z - r) * inv);
    const maxCz = Math.floor((z + r) * inv);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this._colliderGrid.get(this._gridKey(cx, cz));
        if (bucket && checkList(bucket)) return true;
      }
    }
    if (this.dynamicColliderFn && checkList(this.dynamicColliderFn(x, z, this._dynamicBuffer))) return true;
    if (this.wagonManager && this.wagonManager.collidesWithWagons(x, z, r, ignoreWagon)) return true;
    return false;
  }

  _resolveThirdPersonDistance(pivot, desiredPos, maxDist) {
    const dir = this._tmpVecC.subVectors(desiredPos, pivot);
    const totalDist = dir.length();
    if (totalDist < 0.001) return 0.5;
    dir.divideScalar(totalDist);

    const pad = 0.24;
    let allowedDist = maxDist;
    const steps = 12;

    const scanPoint = (px, py, pz, list) => {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (
          px + pad > b.min.x && px - pad < b.max.x &&
          py + pad > b.min.y && py - pad < b.max.y &&
          pz + pad > b.min.z && pz - pad < b.max.z
        ) {
          return true;
        }
      }
      return false;
    };

    this._syncColliderGrid();
    const inv = 1 / this._gridCellSize;
    const scanStaticGrid = (px, py, pz) => {
      const minCx = Math.floor((px - pad) * inv);
      const maxCx = Math.floor((px + pad) * inv);
      const minCz = Math.floor((pz - pad) * inv);
      const maxCz = Math.floor((pz + pad) * inv);
      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const bucket = this._colliderGrid.get(this._gridKey(cx, cz));
          if (bucket && scanPoint(px, py, pz, bucket)) return true;
        }
      }
      return false;
    };

    const dynList = this.dynamicColliderFn ? this.dynamicColliderFn(pivot.x, pivot.z, this._dynamicBuffer) : null;

    for (let s = 1; s <= steps; s++) {
      const dist = (s / steps) * maxDist;
      const px = pivot.x + dir.x * dist;
      const py = pivot.y + dir.y * dist;
      const pz = pivot.z + dir.z * dist;

      const groundY = getTerrainHeight(px, pz) + 0.24;
      if (py < groundY || scanStaticGrid(px, py, pz) || (dynList && scanPoint(px, py, pz, dynList))) {
        allowedDist = Math.max(0.62, ((s - 1) / steps) * maxDist);
        break;
      }
    }

    return allowedDist;
  }

  _syncHorseTransform() {
    if (!this.horseRig) return;
    this.horseRig.group.position.copy(this.horsePosition);
    this.horseRig.group.rotation.y = this.horseYaw;
  }

  _syncPlayerRigTransform() {
    if (!this.characterRig) return;
    if (this._mountAnim && this.horseRig && this.activeAction) {
      // Two-stage side-aware mount/dismount:
      // Stage A (0..0.28): step cleanly to the horse's nearest stirrup & face the saddle!
      // Stage B (0.28..1.0): hoist up & swing leg over the saddle into horseYaw (reverse on dismount).
      const ma = this._mountAnim;
      const p = THREE.MathUtils.clamp(this.activeAction.elapsed / Math.max(0.01, this.activeAction.duration), 0, 1);
      const seatPos = this.horseRig.getRiderAnchorWorldPosition(this._tmpVecD);
      const saddleOffsetZ = 0.05;
      const saddleX = this.horsePosition.x + Math.sin(this.horseYaw) * saddleOffsetZ;
      const saddleZ = this.horsePosition.z + Math.cos(this.horseYaw) * saddleOffsetZ;
      const saddleRootY = seatPos.y - this.characterRig._pelvisBaseY * 0.20;
      const seatedEyeY = this.horsePosition.y + this.horseRig.getWithersHeight() * 0.94 + this.characterHeight * 0.44;
      const sideSign = ma.mountSide === 'right' ? -1 : 1;
      const stirrupFaceYaw = this.horseYaw + sideSign * Math.PI * 0.5;

      let curX, curY, curZ, curYaw, curEyeY;
      if (ma.kind === 'mount') {
        if (p < 0.28) {
          const t1 = p / 0.28;
          const s1 = t1 * t1 * (3 - 2 * t1);
          curX = THREE.MathUtils.lerp(ma.fromX, ma.stirrupX, s1);
          curY = THREE.MathUtils.lerp(ma.fromY, ma.stirrupY, s1);
          curZ = THREE.MathUtils.lerp(ma.fromZ, ma.stirrupZ, s1);
          curYaw = ma.fromYaw + shortestAngleDelta(ma.fromYaw, stirrupFaceYaw) * s1;
          curEyeY = curY + this.eyeHeight;
        } else {
          const t2 = (p - 0.28) / 0.72;
          const s2 = t2 * t2 * (3 - 2 * t2);
          const arcLift = Math.sin(s2 * Math.PI) * 0.18 * (ma.horseHeightScale || 1.0);
          curX = THREE.MathUtils.lerp(ma.stirrupX, saddleX, s2);
          curY = THREE.MathUtils.lerp(ma.stirrupY, saddleRootY, s2) + arcLift;
          curZ = THREE.MathUtils.lerp(ma.stirrupZ, saddleZ, s2);
          curYaw = stirrupFaceYaw + shortestAngleDelta(stirrupFaceYaw, this.horseYaw) * s2;
          curEyeY = THREE.MathUtils.lerp(ma.stirrupY + this.eyeHeight, seatedEyeY, s2);
        }
        // Smoothly align camera yaw toward horse forward so 1st-person has zero snap on completion!
        const camGoal = this.horseYaw + Math.PI;
        this.yaw = ma.fromCamYaw + shortestAngleDelta(ma.fromCamYaw, camGoal) * (p * p * (3 - 2 * p));
      } else {
        // Dismount: swing smoothly down from saddle to the chosen side ground point
        const s = p * p * (3 - 2 * p);
        const arcLift = Math.sin(s * Math.PI) * 0.16 * (ma.horseHeightScale || 1.0);
        curX = THREE.MathUtils.lerp(saddleX, ma.toX, s);
        curY = THREE.MathUtils.lerp(saddleRootY, ma.toY, s) + arcLift;
        curZ = THREE.MathUtils.lerp(saddleZ, ma.toZ, s);
        curYaw = this.horseYaw + shortestAngleDelta(this.horseYaw, stirrupFaceYaw) * Math.sin(s * Math.PI * 0.65);
        curEyeY = THREE.MathUtils.lerp(seatedEyeY, ma.toY + this.eyeHeight, s);
      }

      this.characterRig.group.position.set(curX, curY, curZ);
      this.characterRig.group.rotation.y = curYaw;
      this.bodyYaw = curYaw;
      this.position.set(curX, curEyeY, curZ);
    } else if (this.activeWagon) {
      const seatPos = this.wagonSeat === 'passenger'
        ? this.activeWagon.getPassengerWorldPosition(this._tmpVecD)
        : this.activeWagon.getDriverWorldPosition(this._tmpVecD);
      this.characterRig.group.position.set(seatPos.x, seatPos.y - this.characterRig._pelvisBaseY * 0.14, seatPos.z);
      this.characterRig.group.rotation.y = this.activeWagon.yaw;
      const seatedEyeY = seatPos.y + this.characterHeight * 0.42;
      this.position.set(seatPos.x, seatedEyeY, seatPos.z);
    } else if (this.isMounted && this.horseRig) {
      const seatPos = this.horseRig.getRiderAnchorWorldPosition(this._tmpVecD);
      // Keep rider firmly centered over horsePosition XZ (no fore-aft jitter from barrel pitch!) while tracking gentle vertical gait bob
      const saddleOffsetZ = 0.05;
      const riderX = this.horsePosition.x + Math.sin(this.horseYaw) * saddleOffsetZ;
      const riderZ = this.horsePosition.z + Math.cos(this.horseYaw) * saddleOffsetZ;
      this.characterRig.group.position.set(riderX, seatPos.y - this.characterRig._pelvisBaseY * 0.20, riderZ);
      this.characterRig.group.rotation.y = this.horseYaw;
      // Smooth player eye/camera pivot above saddle so galloping never shakes the camera
      const seatedEyeY = this.horsePosition.y + this.horseRig.getWithersHeight() * 0.94 + this.characterHeight * 0.44;
      this.position.set(riderX, seatedEyeY, riderZ);
    } else {
      const feetY = this.position.y - this.eyeHeight;
      this.characterRig.group.position.set(this.position.x, feetY, this.position.z);
      this.characterRig.group.rotation.y = this.bodyYaw;
    }
  }

  _syncRigTransforms() {
    this._syncHorseTransform();
    this._syncPlayerRigTransform();
  }

  _applyCreatorViewOffset(factor = 1.0) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const drawerW = w > 920 ? this._creatorDrawerWidth : 0;
    const shiftX = drawerW * 0.5 * factor;
    if (shiftX > 1) {
      this.camera.setViewOffset(w, h, shiftX, 0, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  _computeCreatorAnchor(outVec) {
    const feetY = this.position.y - this.eyeHeight;
    const hHeight = this.horseRig ? this.horseRig.getWithersHeight() : 1.56;

    if (this._creatorSubject === 'horse' && this.horseRig) {
      // Shift aim slightly forward toward head when zoomed on horse_head!
      const fwdShift = this._creatorCurrent.heightFrac > 0.92 ? 0.82 : 0.14;
      const sx = Math.sin(this.horseYaw) * fwdShift;
      const sz = Math.cos(this.horseYaw) * fwdShift;
      outVec.set(
        this.horsePosition.x + sx,
        this.horsePosition.y + hHeight * this._creatorCurrent.heightFrac,
        this.horsePosition.z + sz
      );
      return;
    }

    if (this._creatorSubject === 'pair' && this.horseRig) {
      outVec.set(
        (this.position.x + this.horsePosition.x) * 0.5,
        Math.min(feetY, this.horsePosition.y) + Math.max(this.characterHeight, hHeight) * this._creatorCurrent.heightFrac,
        (this.position.z + this.horsePosition.z) * 0.5
      );
      return;
    }

    // Default: Traveler subject
    outVec.set(
      this.position.x,
      feetY + this.characterHeight * this._creatorCurrent.heightFrac,
      this.position.z
    );
  }

  _computeGameplayCameraPose(mode, outPos, outQuat, dt = 0.016) {
    if (mode === 'first_person' || this.devMode) {
      outPos.copy(this.position);
      const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
      outQuat.setFromEuler(euler);

      // In 1st-person gameplay, blend camera smoothly to follow the character's animated eyes (position + gaze direction!)
      if (!this.devMode && this.characterRig) {
        const act = this.activeAction;
        const cont = this.continuousAction;
        let targetPosBlend = 0;
        let targetGazeBlend = 0;
        if (act) {
          const p = THREE.MathUtils.clamp(act.elapsed / Math.max(0.01, act.duration), 0, 1);
          const env = Math.min(THREE.MathUtils.smoothstep(p, 0, 0.16), THREE.MathUtils.smoothstep(1 - p, 0, 0.20));
          targetPosBlend = env;
          targetGazeBlend = env * (act.gazeFollow ?? 0.85);
        } else if (cont) {
          targetPosBlend = 1.0;
          targetGazeBlend = cont.gazeFollow ?? 0.72;
        }
        const k = Math.min(1, dt * 11.0);
        this._fpEyePosBlend = THREE.MathUtils.lerp(this._fpEyePosBlend, targetPosBlend, k);
        this._fpEyeGazeBlend = THREE.MathUtils.lerp(this._fpEyeGazeBlend, targetGazeBlend, k);

        if (this._fpEyePosBlend > 0.002 || this._fpEyeGazeBlend > 0.002) {
          this.characterRig.getEyeWorldPose(this._tmpEyePos, this._tmpEyeQuat);
          outPos.lerpVectors(this.position, this._tmpEyePos, this._fpEyePosBlend);
          this._tmpQuatB.copy(outQuat);
          outQuat.slerpQuaternions(this._tmpQuatB, this._tmpEyeQuat, this._fpEyeGazeBlend);
        }
      }
      return;
    }

    // 3rd-Person over-the-shoulder / mounted / wagon chase camera
    const baseDist = this.activeWagon
      ? this.thirdPersonDistance + (this.wagonSeat === 'driver' ? 2.85 : 1.65)
      : (this.isMounted ? this.thirdPersonDistance + 1.25 : this.thirdPersonDistance);
    const feetY = this.position.y - this.eyeHeight;
    const pivotY = this.activeWagon
      ? this.position.y + (this.wagonSeat === 'driver' ? 0.25 : 0.15)
      : (this.isMounted ? this.position.y - 0.15 : feetY + this.characterHeight * 0.80);
    const pivot = this._tmpVecB.set(this.position.x, pivotY, this.position.z);

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    const rightX = cosY;
    const rightZ = -sinY;
    const shoulder = this.isMounted ? 0.24 : this._thirdPersonShoulderX;

    const armX = sinY * cosP;
    const armY = -sinP;
    const armZ = cosY * cosP;

    const targetPos = new THREE.Vector3(
      pivot.x + armX * baseDist + rightX * shoulder,
      pivot.y + armY * baseDist,
      pivot.z + armZ * baseDist + rightZ * shoulder
    );

    const safeDist = this._resolveThirdPersonDistance(pivot, targetPos, baseDist);
    if (safeDist < this._currentThirdPersonDist) {
      this._currentThirdPersonDist = safeDist;
    } else {
      this._currentThirdPersonDist = THREE.MathUtils.lerp(
        this._currentThirdPersonDist,
        safeDist,
        Math.min(1, dt * 8.0)
      );
    }

    const d = this._currentThirdPersonDist;
    const shoulderScale = THREE.MathUtils.clamp((d - 0.8) / 1.5, 0, 1);
    outPos.set(
      pivot.x + armX * d + rightX * shoulder * shoulderScale,
      pivot.y + armY * d,
      pivot.z + armZ * d + rightZ * shoulder * shoulderScale
    );

    const lookAhead = new THREE.Vector3(
      pivot.x - armX * 14 + rightX * shoulder * 0.65 * shoulderScale,
      pivot.y - armY * 14,
      pivot.z - armZ * 14 + rightZ * shoulder * 0.65 * shoulderScale
    );
    this._tmpMat4.lookAt(outPos, lookAhead, THREE.Object3D.DEFAULT_UP);
    outQuat.setFromRotationMatrix(this._tmpMat4);
  }

  _syncCamera(dt = 0.016) {
    if (this.isInPortraitMode()) {
      const k = Math.min(1, dt * 8.5);
      this._creatorCurrent.distance = THREE.MathUtils.lerp(this._creatorCurrent.distance, this._creatorTarget.distance, k);
      this._creatorCurrent.heightFrac = THREE.MathUtils.lerp(this._creatorCurrent.heightFrac, this._creatorTarget.heightFrac, k);
      this._creatorCurrent.orbitYaw += shortestAngleDelta(this._creatorCurrent.orbitYaw, this._creatorTarget.orbitYaw) * k;
      this._creatorCurrent.orbitPitch = THREE.MathUtils.lerp(this._creatorCurrent.orbitPitch, this._creatorTarget.orbitPitch, k);

      this._computeCreatorAnchor(this._creatorTargetWorld);
      this._creatorCurrentWorld.lerp(this._creatorTargetWorld, k);

      const baseYaw = this._creatorSubject === 'horse' ? this.horseYaw : this.bodyYaw;
      const worldOrbit = baseYaw + this._creatorCurrent.orbitYaw;
      let dist = this._creatorCurrent.distance;
      const cosP = Math.cos(this._creatorCurrent.orbitPitch);
      const sinP = Math.sin(this._creatorCurrent.orbitPitch);

      const desiredX = this._creatorCurrentWorld.x + Math.sin(worldOrbit) * cosP * dist;
      const desiredY = this._creatorCurrentWorld.y + sinP * dist;
      const desiredZ = this._creatorCurrentWorld.z + Math.cos(worldOrbit) * cosP * dist;

      // In indoor Shop Fitting Mode, clamp orbit radius against shop walls & counters so camera NEVER clips outside!
      if (this.cameraMode === 'shop') {
        const desiredPos = this._tmpVecA.set(desiredX, desiredY, desiredZ);
        dist = this._resolveThirdPersonDistance(this._creatorCurrentWorld, desiredPos, dist);
      }

      this.camera.position.set(
        this._creatorCurrentWorld.x + Math.sin(worldOrbit) * cosP * dist,
        this._creatorCurrentWorld.y + sinP * dist,
        this._creatorCurrentWorld.z + Math.cos(worldOrbit) * cosP * dist
      );
      this.camera.lookAt(this._creatorCurrentWorld);
      this._applyCreatorViewOffset(1.0);
      return;
    }

    this.camera.clearViewOffset();

    if (this.cameraMode === 'first_person' || this.devMode) {
      this.camera.position.copy(this.position);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
      this.camera.rotation.z = 0;
      return;
    }

    this._computeGameplayCameraPose('third_person', this._tmpVecA, this._tmpQuatA, dt);
    this.camera.position.copy(this._tmpVecA);
    this.camera.quaternion.copy(this._tmpQuatA);
  }
}
