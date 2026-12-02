import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getMapById } from '../../shared/maps.ts';
import {
  EYE_HEIGHT_CROUCH,
  EYE_HEIGHT_STAND,
  computeLookDirection,
  raycastMapDistance,
  resolvePlayerCollisions,
} from '../../shared/physics.ts';
import { ARMS_RACE_LADDER, getWeaponById } from '../../shared/weapons.ts';
import type {
  GameModeId,
  GameSettings,
  KillFeedEntry,
  MapId,
  MatchSnapshot,
  NetPlayerState,
} from '../../shared/types.ts';
import { soundEngine } from '../audio/soundEngine.ts';
import { OfflineMatchSimulation, type OfflineMatchConfig } from '../bots/offlineMatchSim.ts';
import { VfxSystem } from '../effects/vfxSystem.ts';
import { build3DMap, type BuiltMapScene } from '../maps/mapBuilder.ts';
import { createCharacterRig, type CharacterRig } from '../player/characterModel.ts';
import { buildCompositeWeaponModel, type WeaponViewRig } from '../weapons/weaponModel.ts';

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  respawnSec: number;
  weaponId: string;
  weaponName: string;
  weaponCategory: string;
  magAmmo: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  sprinting: boolean;
  crouching: boolean;
  spreadVisual: number;
  fps: number;
  pingMs: number;
  alphaScore: number;
  bravoScore: number;
  timeRemainingSec: number;
  mode: GameModeId;
  mapId: MapId;
  waveNumber: number;
  roundNumber: number;
  bombPlanted: boolean;
  bombFuseSec: number;
  bombSiteA: { x: number; z: number };
  bombSiteB: { x: number; z: number };
  interactPrompt: string | null;
  hitmarkerType: 'none' | 'body' | 'head';
  damageFlash: number;
  damageDirectionAngle: number | null;
  killBanner: string | null;
  accuracyPct: number;
  headshots: number;
  pointerLocked: boolean;
  matchEnded: boolean;
  winnerText: string | null;
  players: NetPlayerState[];
  localPlayerId: string;
  localYaw: number;
  localX: number;
  localZ: number;
  mapSizeHalf: number;
  ownerDisplay: string;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();

export class FpsGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private muzzleLight: THREE.PointLight;
  private vfx: VfxSystem;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private lastFrameMs = performance.now();
  private disposed = false;

  private activeMap: BuiltMapScene | null = null;
  private currentMapId: MapId = 'desert_base';
  private weaponRig: WeaponViewRig | null = null;
  private currentWeaponId = 'vx47';
  private actorRigs = new Map<string, CharacterRig>();

  private modeState: 'menu' | 'offline' | 'online' = 'menu';
  private paused = false;
  private settings: GameSettings;
  private offlineSim: OfflineMatchSimulation | null = null;
  private onlineSendInput: ((payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    weaponId: string;
    interacting?: boolean;
  }) => void) | null = null;
  private onlineSendShoot: ((payload: { yaw: number; pitch: number; ads: boolean }) => void) | null = null;
  private onlineSendReload: (() => void) | null = null;
  private onlineSnapshot: MatchSnapshot | null = null;
  private onlineLocalPlayerId = '';
  private onlinePingMs = 0;

  // Player kinematic state
  private px = 0;
  private py = 0;
  private pz = 0;
  private vy = 0;
  private grounded = true;
  private yaw = 0;
  private pitch = 0;
  private recoilOffsetPitch = 0;
  private recoilOffsetYaw = 0;
  private swayX = 0;
  private swayY = 0;
  private cameraRoll = 0;
  private cameraShake = 0;
  private meleeSwingUntil = 0;
  private bobTime = 0;
  private stepDistAccum = 0;
  private currentFov = 75;

  // Weapon ammo state
  private loadoutSlots: [string, string, string] = ['vx47', 'p19', 'karambit'];
  private activeSlot: 0 | 1 | 2 = 0;
  private slotAmmo: Record<string, { mag: number; reserve: number }> = {};
  private lastShotAt = 0;
  private reloadingUntil = 0;
  private reloadDuration = 0;
  private muzzleFlashUntil = 0;
  private triggerPulledThisPress = false;

  // Inputs
  private keys = new Set<string>();
  private mouseFireHeld = false;
  private mouseAdsHeld = false;
  private adsToggled = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFireHeld = false;
  private touchSprintHeld = false;
  private touchCrouchToggled = false;
  private touchInteracting = false;

  // Feedback
  private hitmarkerType: 'none' | 'body' | 'head' = 'none';
  private hitmarkerUntil = 0;
  private damageFlash = 0;
  private damageWorldAngle: number | null = null;
  private killBannerText: string | null = null;
  private killBannerUntil = 0;
  private streakCount = 0;
  private lastKillAt = 0;
  private lastBombBeepAt = 0;
  private totalShots = 0;
  private totalHits = 0;
  private totalHeadshots = 0;
  private fpsCounter = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lastHudEmit = 0;
  private lastOnlineInputEmit = 0;
  private menuOrbitAngle = 0;

  private onHudUpdate: (hud: HudSnapshot) => void;
  private onKillFeed: (entry: KillFeedEntry) => void;
  private onMatchEndOffline?: (stats: {
    kills: number;
    deaths: number;
    headshots: number;
    won: boolean;
    wave: number;
  }) => void;
  private offlineEndReported = false;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimer: number | null = null;

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    callbacks: {
      onHudUpdate: (hud: HudSnapshot) => void;
      onKillFeed: (entry: KillFeedEntry) => void;
      onMatchEndOffline?: (stats: {
        kills: number;
        deaths: number;
        headshots: number;
        won: boolean;
        wave: number;
      }) => void;
    }
  ) {
    this.container = container;
    this.settings = settings;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onKillFeed = callbacks.onKillFeed;
    this.onMatchEndOffline = callbacks.onMatchEndOffline;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.graphics.quality !== 'Low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.applyQualitySettings();

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    const initW = container.clientWidth || window.innerWidth || 1;
    const initH = container.clientHeight || window.innerHeight || 1;
    const initAspect = initW / Math.max(1, initH);
    const initFov = this.computeBaseFovForAspect(initAspect);
    this.currentFov = initFov;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(initFov, initAspect, 0.08, 360);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x475569, 0.75);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.7);
    this.sunLight.position.set(28, 45, 22);
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.left = -45;
    this.sunLight.shadow.camera.right = 45;
    this.sunLight.shadow.camera.top = 45;
    this.sunLight.shadow.camera.bottom = -45;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.muzzleLight = new THREE.PointLight(0xfef08a, 0, 9, 2);
    this.muzzleLight.position.set(0.18, -0.1, -0.7);
    this.camera.add(this.muzzleLight);

    this.vfx = new VfxSystem(this.scene);

    this.loadMap('desert_base');
    this.equipWeapon('vx47');
    if (this.weaponRig) this.weaponRig.group.visible = false;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private applyQualitySettings() {
    const q = this.settings.graphics;
    const basePr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    const qualityMult = q.quality === 'Low' ? 0.75 : q.quality === 'Medium' ? 0.9 : 1;
    this.renderer.setPixelRatio(Math.max(0.65, basePr * q.resolutionScale * qualityMult));
    const shadowsOn = !this.isSoftwareGl && q.shadows && q.quality !== 'Low';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.sunLight) {
      this.sunLight.castShadow = shadowsOn;
    }
  }

  public updateSettings(settings: GameSettings) {
    this.settings = settings;
    this.applyQualitySettings();
    soundEngine.updateSettings(settings.audio);
  }

  public loadMap(mapId: MapId) {
    if (this.activeMap) {
      this.scene.remove(this.activeMap.root);
      this.activeMap.dispose();
    }
    this.currentMapId = mapId;
    const spec = getMapById(mapId);
    this.scene.background = new THREE.Color(spec.skyColor);
    this.scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity);
    this.hemiLight.color.set(spec.hemiSky);
    this.hemiLight.groundColor.set(spec.hemiGround);
    this.sunLight.color.set(spec.sunColor);
    this.sunLight.intensity = spec.sunIntensity;

    const shadowsOn = !this.isSoftwareGl && this.settings.graphics.shadows && this.settings.graphics.quality !== 'Low';
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.activeMap = build3DMap(spec, maxAniso, shadowsOn);
    this.scene.add(this.activeMap.root);
  }

  private equipWeapon(weaponId: string) {
    if (this.currentWeaponId === weaponId && this.weaponRig) return;
    if (this.weaponRig) {
      this.camera.remove(this.weaponRig.group);
      this.weaponRig.dispose();
    }
    this.currentWeaponId = weaponId;
    const spec = getWeaponById(weaponId);
    this.weaponRig = buildCompositeWeaponModel(spec);
    const aspect = this.camera?.aspect || 1;
    this.weaponRig.group.position.set(aspect < 1 ? 0.14 : 0.24, -0.22, aspect < 1 ? -0.44 : -0.38);
    this.camera.add(this.weaponRig.group);
    if (!this.slotAmmo[weaponId]) {
      this.slotAmmo[weaponId] = { mag: spec.magSize, reserve: spec.reserveAmmo };
    }
    this.reloadingUntil = 0;
  }

  public setMenuPreviewMap(mapId: MapId) {
    this.modeState = 'menu';
    this.offlineSim = null;
    this.clearActorRigs();
    if (this.weaponRig) this.weaponRig.group.visible = false;
    if (this.currentMapId !== mapId) this.loadMap(mapId);
  }

  public startOfflineMatch(config: OfflineMatchConfig) {
    this.clearActorRigs();
    this.loadMap(config.mapId);
    this.modeState = 'offline';
    this.paused = false;
    this.offlineEndReported = false;
    this.loadoutSlots = [config.primaryWeaponId, config.secondaryWeaponId, config.meleeWeaponId];
    this.activeSlot = 0;
    this.slotAmmo = {};
    for (const wid of this.loadoutSlots) {
      const w = getWeaponById(wid);
      this.slotAmmo[wid] = { mag: w.magSize, reserve: w.reserveAmmo };
    }

    this.totalShots = 0;
    this.totalHits = 0;
    this.totalHeadshots = 0;
    this.streakCount = 0;
    this.killBannerText = null;
    this.damageWorldAngle = null;

    this.offlineSim = new OfflineMatchSimulation(config, {
      onKillFeed: (entry) => this.onKillFeed(entry),
      onPlayerDamaged: (fromX, fromZ) => {
        this.damageFlash = 1;
        this.damageWorldAngle = Math.atan2(-(fromX - this.px), -(fromZ - this.pz));
        this.cameraShake = Math.max(this.cameraShake, 0.045);
      },
      onHitConfirm: (headshot, killed) => {
        this.hitmarkerType = headshot ? 'head' : 'body';
        this.hitmarkerUntil = performance.now() + 180;
        soundEngine.playHitmarker(headshot);
        if (killed) {
          const nowMs = performance.now();
          this.streakCount = nowMs - this.lastKillAt < 5500 ? this.streakCount + 1 : 1;
          this.lastKillAt = nowMs;
          if (headshot) this.totalHeadshots += 1;
          soundEngine.playKillConfirm(headshot);
          const multi =
            this.streakCount >= 4
              ? 'UNSTOPPABLE · '
              : this.streakCount === 3
              ? 'TRIPLE KILL · '
              : this.streakCount === 2
              ? 'DOUBLE KILL · '
              : '';
          this.killBannerText = `${multi}${headshot ? 'HEADSHOT · +150' : 'ELIMINATED · +100'}`;
          this.killBannerUntil = nowMs + 1900;
        }
      },
      onExplosion: (x, y, z) => {
        this.vfx.spawnExplosion(_vec3A.set(x, y, z));
        soundEngine.playExplosion();
        this.cameraShake = 0.2;
      },
      onActorFire: (sx, sy, sz, tx, ty, tz, wid) => {
        this.vfx.spawnTracer(_vec3A.set(sx, sy, sz), _vec3B.set(tx, ty, tz), true);
        const dist = Math.hypot(sx - this.px, sz - this.pz);
        const distFactor = Math.max(0.06, 1 - dist / 55);
        soundEngine.playGunshot(getWeaponById(wid).category, distFactor * 0.65);
      },
    });

    const lp = this.offlineSim.getLocalPlayer();
    this.px = lp.x;
    this.py = 0;
    this.pz = lp.z;
    this.vy = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.equipWeapon(lp.weaponId);
    if (this.weaponRig) this.weaponRig.group.visible = true;
    this.requestPointerLockSafe();
  }

  public startOnlineMatch(params: {
    mapId: MapId;
    playerId: string;
    spawn: { x: number; y: number; z: number };
    loadout: [string, string, string];
    sendInput: FpsGameEngine['onlineSendInput'];
    sendShoot: FpsGameEngine['onlineSendShoot'];
    sendReload: FpsGameEngine['onlineSendReload'];
  }) {
    this.clearActorRigs();
    this.offlineSim = null;
    this.loadMap(params.mapId);
    this.modeState = 'online';
    this.paused = false;
    this.onlineLocalPlayerId = params.playerId;
    this.onlineSendInput = params.sendInput;
    this.onlineSendShoot = params.sendShoot;
    this.onlineSendReload = params.sendReload;
    this.onlineSnapshot = null;

    this.loadoutSlots = params.loadout;
    this.activeSlot = 0;
    this.slotAmmo = {};
    for (const wid of this.loadoutSlots) {
      const w = getWeaponById(wid);
      this.slotAmmo[wid] = { mag: w.magSize, reserve: w.reserveAmmo };
    }
    this.totalShots = 0;
    this.totalHits = 0;
    this.totalHeadshots = 0;
    this.streakCount = 0;
    this.killBannerText = null;
    this.damageWorldAngle = null;
    this.px = params.spawn.x;
    this.py = params.spawn.y;
    this.pz = params.spawn.z;
    this.vy = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.equipWeapon(params.loadout[0]);
    if (this.weaponRig) this.weaponRig.group.visible = true;
    this.requestPointerLockSafe();
  }

  public applyOnlineSnapshot(snap: MatchSnapshot, pingMs: number) {
    this.onlineSnapshot = snap;
    this.onlinePingMs = pingMs;
    if (snap.mapId !== this.currentMapId) {
      this.loadMap(snap.mapId);
    }
  }

  public notifyOnlineHit(headshot: boolean) {
    this.totalHits += 1;
    if (headshot) this.totalHeadshots += 1;
    this.hitmarkerType = headshot ? 'head' : 'body';
    this.hitmarkerUntil = performance.now() + 180;
    soundEngine.playHitmarker(headshot);
  }

  public notifyOnlineDamaged() {
    this.damageFlash = 1;
    this.cameraShake = Math.max(this.cameraShake, 0.045);
  }

  public setPaused(p: boolean) {
    this.paused = p;
    if (p && document.pointerLockElement) {
      document.exitPointerLock?.();
    } else if (!p && this.modeState !== 'menu') {
      this.requestPointerLockSafe();
    }
  }

  public requestPointerLockSafe() {
    const isTouchPrimary = window.matchMedia('(pointer: coarse)').matches;
    if (isTouchPrimary) return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // ignore if user dismissed
    }
  }

  // Mobile Touch Imperative Controls
  public setTouchMove(x: number, y: number) {
    this.touchMoveX = x;
    this.touchMoveY = y;
  }

  public addTouchLook(dx: number, dy: number) {
    if (this.paused || this.modeState === 'menu') return;
    const sens = 0.0042 * this.settings.controls.touchSensitivity;
    const inv = this.settings.controls.invertY ? -1 : 1;
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - dy * sens * inv));
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.0005, -0.025, 0.025);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.0005 * inv, -0.02, 0.02);
  }

  public setTouchFire(held: boolean) {
    if (!held) this.triggerPulledThisPress = false;
    this.touchFireHeld = held;
  }

  public toggleTouchAds() {
    this.adsToggled = !this.adsToggled;
  }

  public triggerReload() {
    this.startReload();
  }

  public triggerJump() {
    if (this.grounded && !this.paused && this.modeState !== 'menu') {
      this.vy = 6.9;
      this.grounded = false;
      soundEngine.playJump();
    }
  }

  public toggleTouchCrouch() {
    this.touchCrouchToggled = !this.touchCrouchToggled;
  }

  public setTouchSprint(held: boolean) {
    this.touchSprintHeld = held;
  }

  public setTouchInteract(held: boolean) {
    this.touchInteracting = held;
  }

  public cycleWeaponSlot() {
    this.switchSlot(((this.activeSlot + 1) % 3) as 0 | 1 | 2);
  }

  private switchSlot(slot: 0 | 1 | 2) {
    if (this.offlineSim?.config.mode === 'arms_race') return;
    if (this.activeSlot !== slot) {
      soundEngine.playWeaponSwap();
    }
    this.activeSlot = slot;
    this.equipWeapon(this.loadoutSlots[slot]);
  }

  private startReload() {
    const wep = getWeaponById(this.currentWeaponId);
    if (wep.category === 'Melee' || this.reloadingUntil > performance.now()) return;
    const ammo = this.slotAmmo[this.currentWeaponId];
    if (!ammo || ammo.mag >= wep.magSize) return;
    if (ammo.reserve <= 0 && this.offlineSim?.config.mode !== 'training') return;

    this.reloadingUntil = performance.now() + wep.reloadTimeMs;
    this.reloadDuration = wep.reloadTimeMs;
    soundEngine.playReload();
    if (this.modeState === 'online') {
      this.onlineSendReload?.();
    }
  }

  private finishReloadIfReady(now: number) {
    if (this.reloadingUntil > 0 && now >= this.reloadingUntil) {
      this.reloadingUntil = 0;
      const wep = getWeaponById(this.currentWeaponId);
      const ammo = this.slotAmmo[this.currentWeaponId];
      if (!ammo) return;
      if (this.offlineSim?.config.mode === 'training') {
        ammo.mag = wep.magSize;
        ammo.reserve = wep.reserveAmmo;
      } else {
        const needed = wep.magSize - ammo.mag;
        const take = Math.min(needed, ammo.reserve);
        ammo.mag += take;
        ammo.reserve -= take;
      }
    }
  }

  private computeBaseFovForAspect(aspect: number): number {
    if (aspect >= 1) return 75;
    // Preserve comfortable horizontal awareness in Portrait viewports instead of vertical tunnel vision
    const clampedAspect = Math.max(0.42, aspect);
    const halfHorizRad = THREE.MathUtils.degToRad(44);
    const vFovDeg = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfHorizRad) / clampedAspect));
    return Math.min(106, Math.max(75, vFovDeg));
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextRestored = () => {
    if (!this.disposed) {
      this.lastFrameMs = performance.now();
      this.startLoop();
    }
  };

  private handleOrientationChange = () => {
    this.handleResize();
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => this.handleResize(), 140);
  };

  private handleResize = () => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    if (this.modeState === 'menu') {
      this.currentFov = this.computeBaseFovForAspect(aspect);
      this.camera.fov = this.currentFov;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.modeState === 'menu') return;
    this.keys.add(e.code);
    if (e.code === 'Space') {
      this.triggerJump();
    } else if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'Digit1') {
      this.switchSlot(0);
    } else if (e.code === 'Digit2') {
      this.switchSlot(1);
    } else if (e.code === 'Digit3') {
      this.switchSlot(2);
    } else if (e.code === 'KeyC') {
      if (this.settings.controls.touchControlsMode === 'always') {
        this.touchCrouchToggled = !this.touchCrouchToggled;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleBlur = () => {
    this.keys.clear();
    this.mouseFireHeld = false;
    this.mouseAdsHeld = false;
    this.touchFireHeld = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.modeState === 'menu' || this.paused) return;
    if (document.pointerLockElement !== this.renderer.domElement) return;
    const sens = 0.0022 * this.settings.controls.mouseSensitivity;
    const inv = this.settings.controls.invertY ? -1 : 1;
    this.yaw -= e.movementX * sens;
    this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - e.movementY * sens * inv));
    this.swayX = THREE.MathUtils.clamp(this.swayX - e.movementX * 0.00045, -0.025, 0.025);
    this.swayY = THREE.MathUtils.clamp(this.swayY + e.movementY * 0.00045 * inv, -0.02, 0.02);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.modeState === 'menu' || this.paused) return;
    if (document.pointerLockElement !== this.renderer.domElement) {
      this.requestPointerLockSafe();
    }
    if (e.button === 0) {
      this.mouseFireHeld = true;
    } else if (e.button === 2) {
      if (this.settings.gameplay.toggleAds) {
        this.adsToggled = !this.adsToggled;
      } else {
        this.mouseAdsHeld = true;
      }
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseFireHeld = false;
      this.triggerPulledThisPress = false;
    } else if (e.button === 2) {
      this.mouseAdsHeld = false;
    }
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private clearActorRigs() {
    for (const rig of this.actorRigs.values()) {
      this.scene.remove(rig.group);
      rig.dispose();
    }
    this.actorRigs.clear();
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 0.5) {
        this.fpsCounter = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.stepSimulation(dt, now);
      this.activeMap?.updateAtmosphere(dt, now * 0.001);
      this.vfx.update(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number, now: number) {
    if (this.modeState === 'menu') {
      this.menuOrbitAngle += dt * 0.14;
      const r = 34;
      this.camera.position.set(
        Math.cos(this.menuOrbitAngle) * r,
        15,
        Math.sin(this.menuOrbitAngle) * r
      );
      this.camera.lookAt(0, 2, 0);
      return;
    }

    const mapSpec = getMapById(this.currentMapId);
    let snap: MatchSnapshot | null = null;
    let localActor: NetPlayerState | undefined;

    if (this.modeState === 'offline' && this.offlineSim) {
      localActor = this.offlineSim.getLocalPlayer();
      if (this.offlineSim.config.mode === 'arms_race' && localActor.weaponId !== this.currentWeaponId) {
        this.equipWeapon(localActor.weaponId);
      }
    } else if (this.modeState === 'online' && this.onlineSnapshot) {
      snap = this.onlineSnapshot;
      localActor = snap.players.find((p) => p.id === this.onlineLocalPlayerId);
      if (localActor && snap.mode === 'arms_race' && localActor.weaponId !== this.currentWeaponId) {
        this.equipWeapon(localActor.weaponId);
      }
    }

    const isAlive = localActor ? localActor.alive : true;
    const matchEnded = this.offlineSim?.matchEnded || snap?.matchEnded || false;

    if (this.weaponRig) {
      this.weaponRig.group.visible = isAlive && !matchEnded;
    }

    const isCrouching = this.keys.has('KeyC') || this.touchCrouchToggled;
    const isAds = (this.mouseAdsHeld || this.adsToggled) && isAlive && !this.paused && this.reloadingUntil === 0;
    const moveF = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) + this.touchMoveY;
    const moveR = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) + this.touchMoveX;
    const isMoving = Math.abs(moveF) > 0.05 || Math.abs(moveR) > 0.05;
    const isSprinting =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprintHeld || this.settings.gameplay.autoSprint) &&
      isMoving &&
      !isCrouching &&
      !isAds;

    if (!this.paused && isAlive && !matchEnded) {
      this.finishReloadIfReady(now);

      const wep = getWeaponById(this.currentWeaponId);
      const speed =
        (isCrouching ? 3.2 : isSprinting ? 7.6 : 5.4) * wep.moveSpeedMult * (isAds ? 0.72 : 1);

      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      let dx = fwdX * moveF + rightX * moveR;
      let dz = fwdZ * moveF + rightZ * moveR;
      const len = Math.hypot(dx, dz);
      if (len > 1) {
        dx /= len;
        dz /= len;
      }

      if (!this.grounded) {
        this.vy -= 18.5 * dt;
        this.py += this.vy * dt;
        if (this.py <= 0) {
          this.py = 0;
          this.vy = 0;
          this.grounded = true;
        }
      }

      const resolved = resolvePlayerCollisions(
        { x: this.px + dx * speed * dt, y: this.py, z: this.pz + dz * speed * dt },
        mapSpec
      );
      this.px = resolved.x;
      this.pz = resolved.z;

      if (isMoving && this.grounded) {
        this.bobTime += dt * (isSprinting ? 12 : 8);
        this.stepDistAccum += speed * dt;
        if (this.stepDistAccum > (isSprinting ? 2.1 : 1.7)) {
          this.stepDistAccum = 0;
          soundEngine.playFootstep(isSprinting);
        }
      }

      // Firing
      const fireHeld = this.mouseFireHeld || this.touchFireHeld;
      if (fireHeld) {
        const canFireSingle = wep.automatic || !this.triggerPulledThisPress;
        const intervalMs = (60 / wep.fireRateRpm) * 1000;
        if (canFireSingle && now - this.lastShotAt >= intervalMs && this.reloadingUntil === 0) {
          const ammo = this.slotAmmo[this.currentWeaponId];
          if (wep.category === 'Melee' || (ammo && ammo.mag > 0)) {
            this.triggerPulledThisPress = true;
            this.lastShotAt = now;
            if (wep.category !== 'Melee' && ammo) {
              ammo.mag -= 1;
              if (ammo.mag === 0) {
                setTimeout(() => this.startReload(), 120);
              }
            }
            this.executePlayerShot(isAds, now);
          } else {
            this.triggerPulledThisPress = true;
            this.startReload();
          }
        }
      }
    }

    // Decay recoil & damage flash
    this.recoilOffsetPitch = THREE.MathUtils.damp(this.recoilOffsetPitch, 0, 12, dt);
    this.recoilOffsetYaw = THREE.MathUtils.damp(this.recoilOffsetYaw, 0, 12, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 14, dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    // Sync local player into Offline Sim or Online Socket
    let interactPrompt: string | null = null;
    if (this.modeState === 'offline' && this.offlineSim) {
      if (isAlive) {
        this.offlineSim.syncLocalPlayerTransform(
          this.px,
          this.py,
          this.pz,
          this.yaw,
          this.pitch,
          isCrouching,
          this.currentWeaponId
        );
      } else if (localActor) {
        this.px = localActor.x;
        this.py = localActor.y;
        this.pz = localActor.z;
      }
      const res = this.offlineSim.step(dt, this.keys.has('KeyE') || this.touchInteracting);
      interactPrompt = res.interactPrompt;
      snap = this.offlineSim.getSnapshot();

      if (snap.matchEnded && !this.offlineEndReported) {
        this.offlineEndReported = true;
        const lp = this.offlineSim.getLocalPlayer();
        const won =
          snap.winnerText?.includes('Alpha') ||
          snap.winnerText?.includes(lp.name) ||
          snap.winnerText?.includes('Survived') ||
          false;
        this.onMatchEndOffline?.({
          kills: lp.kills,
          deaths: lp.deaths,
          headshots: this.offlineSim.playerHeadshots,
          won,
          wave: snap.waveNumber,
        });
      }
    } else if (this.modeState === 'online') {
      if (localActor && (!isAlive || Math.hypot(this.px - localActor.x, this.pz - localActor.z) > 6)) {
        this.px = localActor.x;
        this.py = localActor.y;
        this.pz = localActor.z;
      }
      if (this.onlineSendInput && now - this.lastOnlineInputEmit > 45) {
        this.lastOnlineInputEmit = now;
        this.onlineSendInput({
          x: this.px,
          y: this.py,
          z: this.pz,
          yaw: this.yaw,
          pitch: this.pitch,
          crouching: isCrouching,
          weaponId: this.currentWeaponId,
          interacting: this.keys.has('KeyE') || this.touchInteracting,
        });
      }
    }

    // Update Camera Pose + Strafe Roll + Sprint FOV
    const eyeHeight = isCrouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND;
    const bobOffset = isMoving && this.grounded && !isAds ? Math.sin(this.bobTime) * 0.045 : 0;
    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;
    const targetRoll = !isAds && isMoving ? -moveR * 0.018 : 0;
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, targetRoll, 12, dt);

    this.camera.position.set(this.px + shakeX, this.py + eyeHeight + bobOffset + shakeY, this.pz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + this.recoilOffsetYaw;
    this.camera.rotation.x = Math.max(-1.45, Math.min(1.45, this.pitch + this.recoilOffsetPitch));
    this.camera.rotation.z = this.cameraRoll;

    const targetWep = getWeaponById(this.currentWeaponId);
    const baseFov = this.computeBaseFovForAspect(this.camera.aspect || 1);
    const targetFov = isAds
      ? Math.min(baseFov - 6, baseFov * (targetWep.adsFov / 75))
      : isSprinting
      ? baseFov + 4.5
      : baseFov;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 14, dt);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 10, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 10, dt);

    // Weapon Viewmodel kinematics (sway, sprint cant, melee slash, reload drop)
    if (this.weaponRig) {
      const isPortraitAspect = (this.camera.aspect || 1) < 1;
      const meleeActive = now < this.meleeSwingUntil;
      const meleeProgress = meleeActive ? 1 - (this.meleeSwingUntil - now) / 220 : 0;
      const meleeArc = meleeActive ? Math.sin(meleeProgress * Math.PI) : 0;

      const targetX = (isAds ? 0 : isPortraitAspect ? 0.14 : 0.24) + this.swayX - meleeArc * 0.22;
      const targetY =
        (this.reloadingUntil > now ? -0.34 : isAds ? -0.135 : -0.22 + bobOffset * 0.4) +
        this.swayY -
        meleeArc * 0.06;
      const targetZ =
        (isAds ? -0.27 : isPortraitAspect ? -0.44 : -0.38) - meleeArc * 0.18;

      this.weaponRig.group.position.x = THREE.MathUtils.damp(this.weaponRig.group.position.x, targetX, 16, dt);
      this.weaponRig.group.position.y = THREE.MathUtils.damp(this.weaponRig.group.position.y, targetY, 16, dt);
      this.weaponRig.group.position.z = THREE.MathUtils.damp(
        this.weaponRig.group.position.z,
        targetZ + this.recoilOffsetPitch * 1.4,
        18,
        dt
      );
      this.weaponRig.group.rotation.x = this.recoilOffsetPitch * 2.2 - meleeArc * 0.85;
      this.weaponRig.group.rotation.y = THREE.MathUtils.damp(
        this.weaponRig.group.rotation.y,
        (isSprinting && !isAds ? 0.28 : 0) + meleeArc * 0.9,
        14,
        dt
      );
      this.weaponRig.group.rotation.z = THREE.MathUtils.damp(
        this.weaponRig.group.rotation.z,
        (isSprinting && !isAds ? 0.18 : 0) - this.swayX * 2.5 + meleeArc * 0.45,
        14,
        dt
      );
      const flashVisible = now < this.muzzleFlashUntil;
      this.weaponRig.muzzleFlash.visible = flashVisible;
      this.muzzleLight.intensity = flashVisible ? 3.2 : 0;
      if (flashVisible) {
        this.weaponRig.muzzleFlash.rotation.z = Math.random() * Math.PI;
      }
    }

    // Update 3D Flag / Bomb meshes + C4 audio beep + Remote/Bot Character Rigs
    if (snap && this.activeMap) {
      const showFlags = snap.mode === 'ctf';
      this.activeMap.flagAlphaMesh.visible = showFlags && !snap.flags.alpha.carrierId;
      this.activeMap.flagBravoMesh.visible = showFlags && !snap.flags.bravo.carrierId;
      this.activeMap.flagAlphaMesh.position.set(snap.flags.alpha.x, 0, snap.flags.alpha.z);
      this.activeMap.flagBravoMesh.position.set(snap.flags.bravo.x, 0, snap.flags.bravo.z);

      this.activeMap.bombSiteMarkers.visible = snap.mode === 'bomb';
      this.activeMap.bombMesh.visible = snap.mode === 'bomb' && snap.bombState.planted;
      this.activeMap.bombMesh.position.set(snap.bombState.x, 0, snap.bombState.z);

      if (snap.mode === 'bomb' && snap.bombState.planted && !snap.matchEnded) {
        const urgent = snap.bombState.fuseRemainingSec < 10;
        const interval = urgent ? 380 : 950;
        if (now - this.lastBombBeepAt > interval) {
          this.lastBombBeepAt = now;
          soundEngine.playBombBeep(urgent);
        }
      }

      this.syncActorRigs(snap.players, dt, now);
    }

    // Emit HUD snapshot at ~15Hz
    if (snap && now - this.lastHudEmit > 65) {
      this.lastHudEmit = now;
      const ammo = this.slotAmmo[this.currentWeaponId] || { mag: targetWep.magSize, reserve: targetWep.reserveAmmo };
      const reloadProgress =
        this.reloadingUntil > now
          ? 1 - (this.reloadingUntil - now) / Math.max(1, this.reloadDuration)
          : 0;

      const relDmgAngle =
        this.damageFlash > 0.04 && this.damageWorldAngle !== null
          ? this.damageWorldAngle - this.yaw
          : null;

      const shots = this.modeState === 'offline' && this.offlineSim ? this.offlineSim.playerShots : this.totalShots;
      const hits = this.modeState === 'offline' && this.offlineSim ? this.offlineSim.playerHits : this.totalHits;
      const headshots =
        this.modeState === 'offline' && this.offlineSim ? this.offlineSim.playerHeadshots : this.totalHeadshots;
      const accuracyPct = shots > 0 ? Math.min(100, Math.round((hits / shots) * 100)) : 0;

      this.onHudUpdate({
        hp: localActor?.hp ?? 100,
        maxHp: localActor?.maxHp ?? 100,
        armor: localActor?.armor ?? 0,
        alive: localActor?.alive ?? true,
        respawnSec: 3,
        weaponId: this.currentWeaponId,
        weaponName: targetWep.name,
        weaponCategory: targetWep.category,
        magAmmo: ammo.mag,
        reserveAmmo: ammo.reserve,
        reloading: this.reloadingUntil > now,
        reloadProgress,
        ads: isAds,
        sprinting: isSprinting,
        crouching: isCrouching,
        spreadVisual: (isAds ? 4 : isMoving ? 14 : 8) + this.recoilOffsetPitch * 260,
        fps: this.fpsCounter,
        pingMs: this.modeState === 'online' ? this.onlinePingMs : 0,
        alphaScore: snap.alphaScore,
        bravoScore: snap.bravoScore,
        timeRemainingSec: snap.timeRemainingSec,
        mode: snap.mode,
        mapId: this.currentMapId,
        waveNumber: snap.waveNumber,
        roundNumber: snap.roundNumber,
        bombPlanted: snap.bombState.planted,
        bombFuseSec: Math.ceil(snap.bombState.fuseRemainingSec),
        bombSiteA: { x: mapSpec.bombSiteA.x, z: mapSpec.bombSiteA.z },
        bombSiteB: { x: mapSpec.bombSiteB.x, z: mapSpec.bombSiteB.z },
        interactPrompt,
        hitmarkerType: now < this.hitmarkerUntil ? this.hitmarkerType : 'none',
        damageFlash: this.damageFlash,
        damageDirectionAngle: relDmgAngle,
        killBanner: now < this.killBannerUntil ? this.killBannerText : null,
        accuracyPct,
        headshots,
        pointerLocked: document.pointerLockElement === this.renderer.domElement,
        matchEnded: snap.matchEnded,
        winnerText: snap.winnerText,
        players: snap.players,
        localPlayerId: localActor?.id || 'local_player',
        localYaw: this.yaw,
        localX: this.px,
        localZ: this.pz,
        mapSizeHalf: mapSpec.sizeHalf,
        ownerDisplay: snap.ownerDisplay,
      });
    }
  }

  private executePlayerShot(isAds: boolean, now: number) {
    const wep = getWeaponById(this.currentWeaponId);
    soundEngine.playGunshot(wep.category);

    this.recoilOffsetPitch += wep.recoilPitch * (isAds ? 0.65 : 1);
    this.recoilOffsetYaw += (Math.random() - 0.5) * wep.recoilYaw * 2;
    this.cameraShake = Math.max(this.cameraShake, wep.recoilPitch * 0.45);
    if (wep.category === 'Melee') {
      this.meleeSwingUntil = now + 220;
    } else {
      this.muzzleFlashUntil = now + 55;
    }

    const eyeY = this.camera.position.y;
    const origin = { x: this.px, y: eyeY, z: this.pz };
    const muzzleWorld = _vec3A.set(0.18, -0.14, -0.55).applyMatrix4(this.camera.matrixWorld);

    // Check reactive Training Arena steel targets
    let hitTargetPlate = false;
    if (this.activeMap && this.activeMap.targetMeshes.length > 0) {
      const look = computeLookDirection(this.yaw, this.pitch, isAds ? wep.adsSpread : wep.baseSpread);
      _vec3C.set(origin.x, origin.y, origin.z);
      _vec3B.set(look.x, look.y, look.z).normalize();
      _raycaster.set(_vec3C, _vec3B);
      _raycaster.far = wep.range;
      const intersects = _raycaster.intersectObjects(this.activeMap.targetMeshes, false);
      if (intersects.length > 0) {
        const first = intersects[0];
        const wallDist = raycastMapDistance(origin, look, getMapById(this.currentMapId), wep.range);
        if (first.distance <= wallDist + 0.1) {
          hitTargetPlate = true;
          this.activeMap.triggerTargetHit(first.object as THREE.Mesh);
          this.vfx.spawnImpact(first.point, false, 7, true);
          if (wep.category !== 'Melee') {
            this.vfx.spawnTracer(muzzleWorld, first.point);
          }
          soundEngine.playTargetHit();
          this.hitmarkerType = 'body';
          this.hitmarkerUntil = now + 180;
          this.killBannerText = `TARGET HIT · ${Math.round(first.distance)}m`;
          this.killBannerUntil = now + 1100;
        }
      }
    }

    if (this.modeState === 'offline' && this.offlineSim) {
      const hits = this.offlineSim.fireLocalShot(origin, this.yaw, this.pitch, isAds, this.currentWeaponId);
      if (!hitTargetPlate) {
        for (const h of hits) {
          _vec3B.set(h.hitPoint.x, h.hitPoint.y, h.hitPoint.z);
          if (wep.category !== 'Melee') {
            this.vfx.spawnTracer(muzzleWorld, _vec3B);
          }
          this.vfx.spawnImpact(_vec3B, h.hitActor, h.hitActor ? 9 : 5);
        }
      }
    } else if (this.modeState === 'online') {
      this.totalShots += 1;
      this.onlineSendShoot?.({ yaw: this.yaw, pitch: this.pitch, ads: isAds });
      if (!hitTargetPlate) {
        const dir = computeLookDirection(this.yaw, this.pitch, isAds ? wep.adsSpread : wep.baseSpread);
        const dist = raycastMapDistance(origin, dir, getMapById(this.currentMapId), wep.range);
        _vec3B.set(origin.x + dir.x * dist, origin.y + dir.y * dist, origin.z + dir.z * dist);
        if (wep.category !== 'Melee') {
          this.vfx.spawnTracer(muzzleWorld, _vec3B);
        }
        this.vfx.spawnImpact(_vec3B, false, 4);
      }
    }
  }

  private syncActorRigs(players: NetPlayerState[], dt: number, now: number) {
    const activeIds = new Set<string>();
    const localId = this.modeState === 'offline' ? 'local_player' : this.onlineLocalPlayerId;

    for (const p of players) {
      if (p.id === localId) continue;
      activeIds.add(p.id);

      let rig = this.actorRigs.get(p.id);
      if (!rig) {
        rig = createCharacterRig(p.name, p.team);
        rig.group.position.set(p.x, p.y, p.z);
        this.scene.add(rig.group);
        this.actorRigs.set(p.id, rig);
      }

      rig.group.visible = p.alive;
      if (!p.alive) continue;

      const prevX = rig.group.position.x;
      const prevZ = rig.group.position.z;
      rig.group.position.x = THREE.MathUtils.damp(prevX, p.x, 14, dt);
      rig.group.position.y = p.y;
      rig.group.position.z = THREE.MathUtils.damp(prevZ, p.z, 14, dt);
      rig.group.rotation.y = p.yaw;

      const speed = Math.hypot(p.x - prevX, p.z - prevZ) / Math.max(0.01, dt);
      rig.setLabel(p.name, p.team);
      rig.setHealthRatio(p.hp / Math.max(1, p.maxHp));
      rig.animateWalk(speed, now * 0.001, p.crouching);
    }

    for (const [id, rig] of this.actorRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.group);
        rig.dispose();
        this.actorRigs.delete(id);
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.clearActorRigs();
    this.activeMap?.dispose();
    this.weaponRig?.dispose();
    this.vfx.dispose();
    this.renderer.dispose();
  }
}
