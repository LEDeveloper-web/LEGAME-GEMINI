export type RegionId =
  | 'Asia'
  | 'North America'
  | 'South America'
  | 'Europe'
  | 'Africa'
  | 'Oceania';

export type WeaponCategory =
  | 'Assault Rifle'
  | 'SMG'
  | 'Shotgun'
  | 'Sniper Rifle'
  | 'Pistol'
  | 'Machine Gun'
  | 'Melee';

export type GameModeId =
  | 'tdm'
  | 'dm'
  | 'ctf'
  | 'bomb'
  | 'arms_race'
  | 'zombie'
  | 'training'
  | 'bot_match';

export type MapId =
  | 'desert_base'
  | 'urban_city'
  | 'industrial_factory'
  | 'snow_facility'
  | 'tropical_island'
  | 'warehouse'
  | 'training_arena'
  | 'abandoned_town';

export type BotDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Veteran';
export type TeamId = 'alpha' | 'bravo' | 'ffa' | 'zombie';
export type GraphicsQuality = 'Low' | 'Medium' | 'High' | 'Ultra';

export interface WeaponSpec {
  id: string;
  name: string;
  category: WeaponCategory;
  damage: number;
  headshotMult: number;
  fireRateRpm: number;
  reloadTimeMs: number;
  magSize: number;
  reserveAmmo: number;
  recoilPitch: number;
  recoilYaw: number;
  baseSpread: number;
  adsSpread: number;
  range: number;
  pellets: number;
  moveSpeedMult: number;
  adsFov: number;
  automatic: boolean;
  slot: 1 | 2 | 3;
  colorAccent: string;
  description: string;
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  materialTag?: 'concrete' | 'sandstone' | 'metal' | 'wood' | 'snow' | 'crate' | 'foliage' | 'brick';
  propType?: 'building' | 'wall' | 'crate' | 'barrel' | 'pillar' | 'vehicle' | 'container' | 'tree' | 'bunker' | 'tank' | 'ramp' | 'platform';
  destructible?: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MapSpec {
  id: MapId;
  name: string;
  theme: string;
  description: string;
  sizeHalf: number;
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  groundColor: string;
  groundPattern: 'sand' | 'asphalt' | 'concrete' | 'snow' | 'grass' | 'industrial' | 'grid' | 'dirt';
  indoor: boolean;
  colliders: AABB[];
  alphaSpawns: Vec3[];
  bravoSpawns: Vec3[];
  ffaSpawns: Vec3[];
  zombieSpawns: Vec3[];
  flagAlpha: Vec3;
  flagBravo: Vec3;
  bombSiteA: Vec3;
  bombSiteB: Vec3;
}

export interface ModeSpec {
  id: GameModeId;
  name: string;
  shortName: string;
  description: string;
  teamBased: boolean;
  defaultDurationSec: number;
  defaultScoreLimit: number;
  supportsBots: boolean;
  objectiveLabel: string;
}

export interface AccountProfile {
  id: number;
  leid: string;
  username: string;
  displayName: string;
  email?: string;
  verified: boolean;
  avatarColor: string;
  avatarInitials: string;
  region: RegionId;
  level: number;
  xp: number;
  totalMatches: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  favoriteMode: string;
  favoriteWeapon: string;
  createdAt: string;
}

export interface FriendEntry {
  friendshipId: number;
  id: number;
  leid: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarInitials: string;
  level: number;
  region: RegionId;
  verified: boolean;
  online: boolean;
  currentServerId: string | null;
  currentServerName: string | null;
  status: 'accepted' | 'pending_incoming' | 'pending_outgoing' | 'blocked';
}

export interface ServerInviteItem {
  id: number;
  serverId: string;
  serverName: string;
  mapId: MapId;
  mode: GameModeId;
  requiresPasscode: boolean;
  allowInviteBypass: boolean;
  fromLeid: string;
  fromDisplayName: string;
  createdAt: string;
}

export interface MultiplayerServerInfo {
  id: string;
  name: string;
  region: RegionId;
  ownerLeid: string | null;
  ownerDisplay: string;
  visibility: 'public' | 'private';
  hasPasscode: boolean;
  allowInviteBypass: boolean;
  mapId: MapId;
  mode: GameModeId;
  maxPlayers: number;
  playerCount: number;
  botCount: number;
  botDifficulty: BotDifficulty;
  matchDurationSec: number;
  weaponRestriction: 'all' | 'rifles_only' | 'pistols_only' | 'snipers_only' | 'melee_only';
  status: 'waiting' | 'in_progress';
  isLocalLan: boolean;
  lanAddress?: string;
  createdAt: number;
}

export interface NetPlayerState {
  id: string;
  leid?: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  weaponId: string;
  kills: number;
  deaths: number;
  score: number;
  armsTier: number;
  carryingFlag?: 'alpha' | 'bravo' | null;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerTeam: TeamId;
  victimName: string;
  victimTeam: TeamId;
  weaponName: string;
  headshot: boolean;
  timestamp: number;
}

export interface MatchSnapshot {
  serverId: string;
  mode: GameModeId;
  mapId: MapId;
  timeRemainingSec: number;
  alphaScore: number;
  bravoScore: number;
  roundNumber: number;
  waveNumber: number;
  bombState: {
    planted: boolean;
    site: 'A' | 'B' | null;
    x: number;
    y: number;
    z: number;
    fuseRemainingSec: number;
    defusingBy: string | null;
  };
  flags: {
    alpha: { x: number; y: number; z: number; atBase: boolean; carrierId: string | null };
    bravo: { x: number; y: number; z: number; atBase: boolean; carrierId: string | null };
  };
  players: NetPlayerState[];
  matchEnded: boolean;
  winnerText: string | null;
  ownerDisplay: string;
  ownerLeid: string | null;
}

export interface TouchButtonLayout {
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  scale: number; // 0.6..1.6
}

export interface GameSettings {
  graphics: {
    quality: GraphicsQuality;
    resolutionScale: number;
    shadows: boolean;
    textureQuality: 'Low' | 'Medium' | 'High';
    effectsQuality: 'Low' | 'Medium' | 'High';
    fpsLimit: 0 | 30 | 60 | 120;
  };
  audio: {
    masterVolume: number;
    musicVolume: number;
    sfxVolume: number;
    muted: boolean;
  };
  controls: {
    mouseSensitivity: number;
    touchSensitivity: number;
    invertY: boolean;
    touchControlsMode: 'auto' | 'always' | 'off';
    touchButtons: {
      shoot: TouchButtonLayout;
      aim: TouchButtonLayout;
      reload: TouchButtonLayout;
      jump: TouchButtonLayout;
      crouch: TouchButtonLayout;
      sprint: TouchButtonLayout;
      swap: TouchButtonLayout;
      interact: TouchButtonLayout;
    };
  };
  network: {
    preferredRegion: RegionId;
  };
  gameplay: {
    crosshairStyle: 'cross' | 'dot' | 'tactical';
    crosshairColor: string;
    showFpsPing: boolean;
    showMinimap: boolean;
    toggleAds: boolean;
    autoSprint: boolean;
    language: 'EN' | 'ES' | 'DE' | 'JP';
  };
}

export type DeviceCategory = 'MOBILE' | 'TABLET' | 'LAPTOP' | 'OTHER';
export type PerformanceTier = 'low' | 'medium' | 'high' | 'ultra';

export interface DeviceSessionInfo {
  id: number;
  deviceType: DeviceCategory;
  deviceName: string;
  online: boolean;
  isCurrent: boolean;
  lastSeenAt: string;
  createdAt: string;
  expiresAt: string;
}

export interface DeviceIdentity {
  category: DeviceCategory;
  routePrefix: '/mobile/' | '/table/' | '/laptop/' | '/other/';
  deviceLabel: string;
  os: string;
  browserEngine: string;
  browserInfo: string;
  platform: string;
  touchSupported: boolean;
  pointerType: 'coarse' | 'fine' | 'none';
  physicalScreenMin: number;
  physicalScreenMax: number;
  isSmartTvOrHandheld: boolean;
  classificationReason: string;
}

export interface HardwareCapabilities {
  // Graphics
  webglSupported: boolean;
  webgl2Supported: boolean;
  webgpuSupported: boolean;
  hardwareAccelerated: boolean;
  maxTextureSize: number;
  renderingScore: number;
  // Input
  touchSupported: boolean;
  mouseAvailable: boolean;
  keyboardAvailable: boolean;
  gamepadSupported: boolean;
  gamepadConnected: boolean;
  pointerType: 'coarse' | 'fine' | 'none';
  hoverCapable: boolean;
  // Network
  websocketSupported: boolean;
  webrtcSupported: boolean;
  effectiveConnectionType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  saveData: boolean;
  online: boolean;
  // Performance & Display
  deviceMemoryGb: number | null;
  cpuCores: number;
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
  orientation: 'portrait' | 'landscape';
  audioSupported: boolean;
  performanceTier: PerformanceTier;
}

export interface DeviceCapabilities extends DeviceIdentity, HardwareCapabilities {}

export type LanNetworkInterfaceType = 'hotspot' | 'wifi' | 'ethernet' | 'unknown';

export interface LanInterfaceInfo {
  name: string;
  address: string;
  netmask: string;
  networkType: LanNetworkInterfaceType;
  priority: number;
}

export interface LanLobbyPlayer {
  id: string;
  nickname: string;
  leid: string | null;
  team: TeamId;
  isHost: boolean;
  isBot: boolean;
  pingMs: number;
  weaponId: string;
}

export interface LanRoomInfo {
  serverId: string;
  serverName: string;
  hostNickname: string;
  localIp: string;
  allLocalIps: string[];
  port: number;
  address: string;
  networkType: LanNetworkInterfaceType;
  status: 'lobby' | 'in_progress' | 'stopped';
  mapId: MapId;
  mode: GameModeId;
  maxPlayers: number;
  playerCount: number;
  allowBots: boolean;
  botCount: number;
  botDifficulty: BotDifficulty;
  matchDurationSec: number;
  visibility: 'public' | 'private';
  hasPasscode: boolean;
  locked: boolean;
  gameVersion: string;
  players: LanLobbyPlayer[];
}

export interface DiscoveredLanServer {
  serverId: string;
  serverName: string;
  hostNickname: string;
  localIp: string;
  port: number;
  address: string;
  networkType: LanNetworkInterfaceType;
  mapId: MapId;
  mode: GameModeId;
  playerCount: number;
  maxPlayers: number;
  hasPasscode: boolean;
  locked: boolean;
  status: 'lobby' | 'in_progress';
  gameVersion: string;
  pingMs: number;
}



