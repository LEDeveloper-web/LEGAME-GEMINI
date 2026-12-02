import type { GameSettings } from '../../shared/types.ts';
import { recommendRegionFromTimezone } from '../../shared/regions.ts';

const SETTINGS_KEY = 'lefps_settings_v1';
const OFFLINE_STATS_KEY = 'lefps_offline_stats_v1';
const LOADOUT_KEY = 'lefps_loadout_v1';

// Auth token kept strictly in JS memory (never localStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'LEFPS-Client',
  };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

export interface OfflineGuestStats {
  guestName: string;
  matchesPlayed: number;
  wins: number;
  kills: number;
  deaths: number;
  headshots: number;
  bestWave: number;
  xp: number;
  level: number;
}

export function getDefaultOfflineStats(): OfflineGuestStats {
  return {
    guestName: 'LEFPS-Guest',
    matchesPlayed: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    headshots: 0,
    bestWave: 0,
    xp: 0,
    level: 1,
  };
}

export function loadOfflineStats(): OfflineGuestStats {
  try {
    const raw = localStorage.getItem(OFFLINE_STATS_KEY);
    if (!raw) return getDefaultOfflineStats();
    return { ...getDefaultOfflineStats(), ...JSON.parse(raw) };
  } catch {
    return getDefaultOfflineStats();
  }
}

export function saveOfflineStats(stats: OfflineGuestStats) {
  try {
    localStorage.setItem(OFFLINE_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage limits
  }
}

export function recordOfflineMatchStats(delta: {
  kills: number;
  deaths: number;
  headshots: number;
  won: boolean;
  wave?: number;
}): OfflineGuestStats {
  const curr = loadOfflineStats();
  const xpGain = delta.kills * 25 + (delta.won ? 100 : 30);
  const nextXp = curr.xp + xpGain;
  const next: OfflineGuestStats = {
    ...curr,
    matchesPlayed: curr.matchesPlayed + 1,
    wins: curr.wins + (delta.won ? 1 : 0),
    kills: curr.kills + delta.kills,
    deaths: curr.deaths + delta.deaths,
    headshots: curr.headshots + delta.headshots,
    bestWave: Math.max(curr.bestWave, delta.wave || 0),
    xp: nextXp,
    level: Math.max(1, Math.floor(Math.sqrt(nextXp / 200)) + 1),
  };
  saveOfflineStats(next);
  return next;
}

export interface PlayerLoadout {
  primaryId: string;
  secondaryId: string;
  meleeId: string;
}

export function loadPlayerLoadout(): PlayerLoadout {
  try {
    const raw = localStorage.getItem(LOADOUT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.primaryId && parsed.secondaryId && parsed.meleeId) return parsed;
    }
  } catch {
    // ignore
  }
  return { primaryId: 'vx47', secondaryId: 'p19', meleeId: 'karambit' };
}

export function savePlayerLoadout(loadout: PlayerLoadout) {
  try {
    localStorage.setItem(LOADOUT_KEY, JSON.stringify(loadout));
  } catch {
    // ignore
  }
}

export function getDefaultSettings(): GameSettings {
  return {
    graphics: {
      quality: 'High',
      resolutionScale: 1,
      shadows: true,
      textureQuality: 'High',
      effectsQuality: 'High',
      fpsLimit: 0,
    },
    audio: {
      masterVolume: 0.75,
      musicVolume: 0.35,
      sfxVolume: 0.85,
      muted: false,
    },
    controls: {
      mouseSensitivity: 1.0,
      touchSensitivity: 1.15,
      invertY: false,
      touchControlsMode: 'auto',
      touchButtons: {
        shoot: { x: 86, y: 74, scale: 1.15 },
        aim: { x: 75, y: 66, scale: 0.95 },
        reload: { x: 88, y: 50, scale: 0.9 },
        jump: { x: 76, y: 83, scale: 0.95 },
        crouch: { x: 66, y: 84, scale: 0.9 },
        sprint: { x: 14, y: 54, scale: 0.9 },
        swap: { x: 88, y: 36, scale: 0.85 },
        interact: { x: 50, y: 74, scale: 1.0 },
      },
    },
    network: {
      preferredRegion: recommendRegionFromTimezone(),
    },
    gameplay: {
      crosshairStyle: 'tactical',
      crosshairColor: '#10B981',
      showFpsPing: true,
      showMinimap: true,
      toggleAds: false,
      autoSprint: false,
      language: 'EN',
    },
  };
}

export function loadSettings(): GameSettings {
  const def = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      graphics: { ...def.graphics, ...parsed.graphics },
      audio: { ...def.audio, ...parsed.audio },
      controls: {
        ...def.controls,
        ...parsed.controls,
        touchButtons: { ...def.controls.touchButtons, ...(parsed.controls?.touchButtons || {}) },
      },
      network: { ...def.network, ...parsed.network },
      gameplay: { ...def.gameplay, ...parsed.gameplay },
    };
  } catch {
    return def;
  }
}

export function saveSettings(settings: GameSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
