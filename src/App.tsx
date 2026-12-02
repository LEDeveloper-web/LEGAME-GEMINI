import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getModeById } from './shared/modes.ts';
import type {
  AccountProfile,
  DeviceIdentity,
  GameModeId,
  GameSettings,
  HardwareCapabilities,
  KillFeedEntry,
  LanRoomInfo,
  MapId,
  MultiplayerServerInfo,
  ServerInviteItem,
} from './shared/types.ts';
import {
  authHeaders,
  getAuthToken,
  loadOfflineStats,
  loadPlayerLoadout,
  loadSettings,
  recordOfflineMatchStats,
  savePlayerLoadout,
  saveSettings,
  setAuthToken,
  type PlayerLoadout,
} from './frontend/accounts/sessionStore.ts';
import { soundEngine } from './frontend/audio/soundEngine.ts';
import type { OfflineMatchConfig } from './frontend/bots/offlineMatchSim.ts';
import {
  configureGameForCapabilities,
  detectCapabilities,
} from './frontend/device/capabilityDetector.ts';
import {
  detectDeviceIdentity,
  detectHighEntropyDeviceIdentity,
  enforceStrictDeviceRoute,
  getClientDeviceName,
  routeForDevice,
} from './frontend/device/deviceDetector.ts';
import { FpsGameEngine, type HudSnapshot } from './frontend/engine/fpsEngine.ts';
import { LaptopInterface } from './frontend/interfaces/LaptopInterface.tsx';
import { LefpsBrandMark } from './frontend/interfaces/LefpsBrandMark.tsx';
import { MobileInterface } from './frontend/interfaces/MobileInterface.tsx';
import { OtherInterface } from './frontend/interfaces/OtherInterface.tsx';
import { TabletInterface } from './frontend/interfaces/TabletInterface.tsx';
import type { AppScreen, HubTab, SharedInterfaceProps } from './frontend/interfaces/types.ts';
import { FIREBASE_PROJECT_DISPLAY_NAME } from './frontend/lib/firebase.ts';
import { syncAccountToFirestore } from './frontend/lib/firebaseSync.ts';
import { LanMultiplayerClient, getNativeAndroidHost } from './frontend/network/lanClient.ts';
import type { LanHostConfigInput } from './frontend/network/lanSessionTypes.ts';
import { MultiplayerWsClient } from './frontend/network/multiplayerClient.ts';

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  maxHp: 100,
  armor: 50,
  alive: true,
  respawnSec: 0,
  weaponId: 'vx47',
  weaponName: 'VX-47 Tactical',
  weaponCategory: 'Assault Rifle',
  magAmmo: 30,
  reserveAmmo: 120,
  reloading: false,
  reloadProgress: 0,
  ads: false,
  sprinting: false,
  crouching: false,
  spreadVisual: 8,
  fps: 60,
  pingMs: 0,
  alphaScore: 0,
  bravoScore: 0,
  timeRemainingSec: 300,
  mode: 'tdm',
  mapId: 'desert_base',
  waveNumber: 1,
  roundNumber: 1,
  bombPlanted: false,
  bombFuseSec: 0,
  bombSiteA: { x: 14, z: -12 },
  bombSiteB: { x: -14, z: 12 },
  interactPrompt: null,
  hitmarkerType: 'none',
  damageFlash: 0,
  damageDirectionAngle: null,
  killBanner: null,
  accuracyPct: 0,
  headshots: 0,
  pointerLocked: false,
  matchEnded: false,
  winnerText: null,
  players: [],
  localPlayerId: 'local_player',
  localYaw: 0,
  localX: 0,
  localZ: 0,
  mapSizeHalf: 45,
  ownerDisplay: 'Local',
};

function initStrictIdentityAndRoute(): DeviceIdentity {
  const identity = detectDeviceIdentity();
  enforceStrictDeviceRoute(identity);
  return identity;
}

export default function App() {
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsGameEngine | null>(null);
  const wsClientRef = useRef<MultiplayerWsClient | null>(null);
  const customWsClientRef = useRef<MultiplayerWsClient | null>(null);
  const lanClientRef = useRef<LanMultiplayerClient | null>(null);
  const lanHostTokenRef = useRef<string | null>(null);
  const lanUsingNativeBridgeRef = useRef(false);

  // Strict separation: Device Identity determines route; Capabilities configure graphics/controls/audio
  const [deviceIdentity, setDeviceIdentity] = useState<DeviceIdentity>(() =>
    initStrictIdentityAndRoute()
  );
  const [capabilities, setCapabilities] = useState<HardwareCapabilities>(() =>
    detectCapabilities(deviceIdentity)
  );
  const [bootProgress, setBootProgress] = useState(25);
  const [bootLoading, setBootLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [screen, setScreen] = useState<AppScreen>('title');
  const [hubTab, setHubTab] = useState<HubTab>('singleplayer');
  const [settings, setSettings] = useState<GameSettings>(() => {
    const loaded = loadSettings();
    const hasSaved = Boolean(localStorage.getItem('lefps_settings_v1'));
    if (!hasSaved) {
      return configureGameForCapabilities(deviceIdentity, capabilities, loaded);
    }
    return loaded;
  });
  const [loadout, setLoadout] = useState<PlayerLoadout>(() => loadPlayerLoadout());
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [selectedPreviewMap, setSelectedPreviewMap] = useState<MapId>('desert_base');

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [paused, setPaused] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showInMatchSettings, setShowInMatchSettings] = useState(false);

  const [lastOfflineConfig, setLastOfflineConfig] = useState<OfflineMatchConfig | null>(null);
  const [activeServer, setActiveServer] = useState<MultiplayerServerInfo | null>(null);
  const [invites, setInvites] = useState<ServerInviteItem[]>([]);
  const [networkNotice, setNetworkNotice] = useState<string | null>(null);
  const [inviteToast, setInviteToast] = useState<ServerInviteItem | null>(null);

  // Real Local LAN (Hotspot / Wi-Fi / IP) Host & Client State
  const [lanRoom, setLanRoom] = useState<LanRoomInfo | null>(null);
  const [lanIsHost, setLanIsHost] = useState(false);
  const [lanPingMs, setLanPingMs] = useState(1);
  const [lanConnecting, setLanConnecting] = useState(false);
  const [lanError, setLanError] = useState<string | null>(null);
  const [lanHostDisconnectedNotice, setLanHostDisconnectedNotice] = useState<string | null>(null);

  const loadoutRef = useRef(loadout);
  loadoutRef.current = loadout;
  const accountRef = useRef(account);
  accountRef.current = account;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const activeServerRef = useRef(activeServer);
  activeServerRef.current = activeServer;
  const lanRoomRef = useRef(lanRoom);
  lanRoomRef.current = lanRoom;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const deviceIdentityRef = useRef(deviceIdentity);
  deviceIdentityRef.current = deviceIdentity;
  const selectedPreviewMapRef = useRef(selectedPreviewMap);
  selectedPreviewMapRef.current = selectedPreviewMap;

  // Boot loading screen progress
  useEffect(() => {
    const t1 = window.setTimeout(() => setBootProgress(72), 140);
    const t2 = window.setTimeout(() => setBootProgress(100), 320);
    const t3 = window.setTimeout(() => setBootLoading(false), 500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, []);

  // Track Fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore fullscreen permission rejections in embedded iframes
    }
  }, []);

  // High-entropy Chromium Client Hints check + Central Server device verification on mount
  useEffect(() => {
    let cancelled = false;

    const verifyIdentity = async () => {
      const isMatchActive = () =>
        screenRef.current === 'playing' ||
        Boolean(activeServerRef.current) ||
        Boolean(lanRoomRef.current);
      if (isMatchActive()) return;

      const refined = await detectHighEntropyDeviceIdentity();
      if (cancelled || isMatchActive()) return;

      if (refined.category !== deviceIdentityRef.current.category) {
        enforceStrictDeviceRoute(refined);
        setDeviceIdentity(refined);
        setCapabilities(detectCapabilities(refined));
      }

      try {
        const res = await fetch(
          `/device_server/api/devices/verify?route=${encodeURIComponent(window.location.pathname)}`,
          { headers: authHeaders(), credentials: 'include' }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (isMatchActive()) return;

        if (
          data?.serverConfidence === 'high' &&
          data?.serverDetectedCategory &&
          data.serverDetectedCategory !== deviceIdentityRef.current.category
        ) {
          const cat = data.serverDetectedCategory as DeviceIdentity['category'];
          const serverSyncedIdentity: DeviceIdentity = {
            ...deviceIdentityRef.current,
            category: cat,
            routePrefix: routeForDevice(cat),
            os: data.os || deviceIdentityRef.current.os,
            deviceLabel: getClientDeviceName(cat, data.os || deviceIdentityRef.current.os),
            browserInfo: data.browserInfo || deviceIdentityRef.current.browserInfo,
            classificationReason: 'Server HTTP header verification',
          };
          enforceStrictDeviceRoute(serverSyncedIdentity);
          setDeviceIdentity(serverSyncedIdentity);
          setCapabilities(detectCapabilities(serverSyncedIdentity));
        } else {
          enforceStrictDeviceRoute(deviceIdentityRef.current);
        }
      } catch {
        // Offline singleplayer remains functional without server verification
      }
    };

    void verifyIdentity();
    return () => {
      cancelled = true;
    };
  }, []);

  // Orientation / zoom / resize MUST ONLY refresh capabilities — NEVER change device identity or redirect.
  // Popstate re-enforces the detected device route unless the player is actively in a match.
  useEffect(() => {
    let orientTimer: number | null = null;

    const handleOrientationOrResize = () => {
      setCapabilities(detectCapabilities(deviceIdentityRef.current));
    };

    const handleOrientationChange = () => {
      handleOrientationOrResize();
      if (orientTimer) window.clearTimeout(orientTimer);
      orientTimer = window.setTimeout(handleOrientationOrResize, 140);
    };

    const handlePopState = () => {
      if (screenRef.current === 'playing' || activeServerRef.current || lanRoomRef.current) return;
      const freshIdentity = detectDeviceIdentity();
      enforceStrictDeviceRoute(freshIdentity);
      setDeviceIdentity(freshIdentity);
      setCapabilities(detectCapabilities(freshIdentity));
    };

    window.addEventListener('orientationchange', handleOrientationChange);
    window.addEventListener('resize', handleOrientationOrResize);
    window.visualViewport?.addEventListener('resize', handleOrientationOrResize);
    window.addEventListener('popstate', handlePopState);
    return () => {
      if (orientTimer) window.clearTimeout(orientTimer);
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.removeEventListener('resize', handleOrientationOrResize);
      window.visualViewport?.removeEventListener('resize', handleOrientationOrResize);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const refreshInvites = useCallback(async () => {
    if (!accountRef.current && !getAuthToken()) {
      setInvites([]);
      return;
    }
    try {
      const res = await fetch('/device_server/api/invitations/', {
        headers: authHeaders(),
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setInvites(data.invites || []);
      }
    } catch {
      // ignore offline
    }
  }, []);

  // Restore unified HttpOnly cookie session on initial load
  useEffect(() => {
    fetch('/device_server/api/accounts/me', {
      headers: authHeaders(),
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.account) {
          setAccount(d.account);
        }
      })
      .catch(() => {});
  }, []);

  // Keep central device metadata, session heartbeat & Firestore synced for the unified LEID account
  useEffect(() => {
    if (!account) return;
    const syncBody = JSON.stringify({
      deviceType: deviceIdentity.category,
      deviceName: `${deviceIdentity.deviceLabel} · ${deviceIdentity.browserInfo}`,
    });

    fetch('/device_server/api/devices/sync', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: syncBody,
    }).catch(() => {});
    void syncAccountToFirestore(account, deviceIdentity.category).catch(() => {});

    const hb = window.setInterval(() => {
      fetch('/device_server/api/sessions/heartbeat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: syncBody,
      }).catch(() => {});
    }, 60_000);

    return () => window.clearInterval(hb);
  }, [account, deviceIdentity.category, deviceIdentity.deviceLabel, deviceIdentity.browserInfo]);

  const canRender3D = capabilities.webglSupported || capabilities.webgl2Supported;

  // Mount Three.js FPS Engine once when WebGL is supported
  useEffect(() => {
    if (!canRender3D) return;
    const container = canvasContainerRef.current;
    if (!container) return;

    soundEngine.updateSettings(settings.audio);
    const engine = new FpsGameEngine(container, settings, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onKillFeed: (entry) => setKillFeed((prev) => [entry, ...prev].slice(0, 6)),
      onMatchEndOffline: (stats) => {
        recordOfflineMatchStats(stats);
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [canRender3D]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep engine & sound settings synced
  useEffect(() => {
    saveSettings(settings);
    engineRef.current?.updateSettings(settings);
    soundEngine.updateSettings(settings.audio);
  }, [settings]);

  const createMatchWsHandlers = useCallback(
    (getClient: () => MultiplayerWsClient | null, onAuthReady?: (client: MultiplayerWsClient) => void) => ({
      onAuthOk: () => {
        const cli = getClient();
        if (cli && onAuthReady) onAuthReady(cli);
      },
      onJoinedServer: ({
        server,
        playerId,
        spawn,
      }: {
        server: MultiplayerServerInfo;
        playerId: string;
        spawn: { x: number; y: number; z: number };
      }) => {
        const cli = getClient();
        if (!cli || !engineRef.current) return;
        setActiveServer(server);
        setKillFeed([]);
        setPaused(false);
        setShowInMatchSettings(false);
        setNetworkNotice(null);
        setScreen('playing');
        const l = loadoutRef.current;
        engineRef.current.startOnlineMatch({
          mapId: server.mapId,
          playerId,
          spawn,
          loadout: [l.primaryId, l.secondaryId, l.meleeId],
          sendInput: cli.sendInput,
          sendShoot: cli.sendShoot,
          sendReload: cli.sendReload,
        });
      },
      onJoinError: (err: string) => {
        setNetworkNotice(err);
      },
      onSnapshot: (snap: Parameters<FpsGameEngine['applyOnlineSnapshot']>[0], pingMs: number) => {
        engineRef.current?.applyOnlineSnapshot(snap, pingMs);
      },
      onKillFeed: (entry: KillFeedEntry) => {
        setKillFeed((prev) => [entry, ...prev].slice(0, 6));
      },
      onHitConfirm: (headshot: boolean) => {
        engineRef.current?.notifyOnlineHit(headshot);
      },
      onTookDamage: () => {
        engineRef.current?.notifyOnlineDamaged();
      },
      onServerInvite: (invite: ServerInviteItem) => {
        setInviteToast(invite);
        void refreshInvites();
      },
      onFriendRequest: (fromDisplayName: string) => {
        setNetworkNotice(`New friend request from ${fromDisplayName}`);
      },
    }),
    [refreshInvites]
  );

  // Persistent main host WebSocket for presence, invites, and same-host online/local rooms
  useEffect(() => {
    if (!capabilities.websocketSupported) return;
    const client = new MultiplayerWsClient(createMatchWsHandlers(() => wsClientRef.current));
    wsClientRef.current = client;
    client.connect();

    return () => {
      client.close();
      wsClientRef.current = null;
    };
  }, [createMatchWsHandlers, capabilities.websocketSupported]);

  // Re-authenticate presence socket & load invites whenever account or device identity changes
  useEffect(() => {
    const guestName = loadOfflineStats().guestName;
    wsClientRef.current?.authenticate(
      getAuthToken(),
      account?.displayName || guestName,
      deviceIdentity.category
    );
    void refreshInvites();
  }, [account, deviceIdentity.category, refreshInvites]);

  // Keyboard shortcuts during gameplay (Tab scoreboard, Escape pause) & Title screen (Enter/Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          setScreen('hub');
        }
        return;
      }
      if (screenRef.current !== 'playing') return;

      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      } else if (e.code === 'Escape') {
        setPaused((prev) => {
          const next = !prev;
          engineRef.current?.setPaused(next);
          if (!next) setShowInMatchSettings(false);
          return next;
        });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        setShowScoreboard(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const handleStartOffline = useCallback((config: OfflineMatchConfig) => {
    if (!engineRef.current) {
      setNetworkNotice('3D WebGL rendering is unavailable on this browser/device.');
      return;
    }
    soundEngine.unlock();
    setLastOfflineConfig(config);
    setActiveServer(null);
    setKillFeed([]);
    setPaused(false);
    setShowInMatchSettings(false);
    setSelectedPreviewMap(config.mapId);
    setScreen('playing');
    engineRef.current.startOfflineMatch(config);
  }, []);

  const handleQuickPlay = useCallback(() => {
    if (!canRender3D) {
      setScreen('hub');
      return;
    }
    const guestName = loadOfflineStats().guestName;
    handleStartOffline({
      mode: 'tdm',
      mapId: selectedPreviewMap,
      botCount: 6,
      botDifficulty: 'Medium',
      durationSec: 300,
      scoreLimit: getModeById('tdm').defaultScoreLimit,
      playerName: account?.displayName || guestName,
      primaryWeaponId: loadout.primaryId,
      secondaryWeaponId: loadout.secondaryId,
      meleeWeaponId: loadout.meleeId,
    });
  }, [account, canRender3D, handleStartOffline, loadout, selectedPreviewMap]);

  const handleJoinOnlineServer = useCallback(
    (server: MultiplayerServerInfo, passcode?: string, customWsUrl?: string) => {
      if (!canRender3D || !capabilities.websocketSupported) {
        setNetworkNotice('Real-time 3D multiplayer requires WebGL and WebSocket support.');
        return;
      }
      soundEngine.unlock();
      setNetworkNotice(null);

      if (customWsUrl) {
        customWsClientRef.current?.close();
        const guestName = loadOfflineStats().guestName;
        const customClient = new MultiplayerWsClient(
          createMatchWsHandlers(
            () => customWsClientRef.current,
            (cli) => {
              cli.authenticate(
                getAuthToken(),
                accountRef.current?.displayName || guestName,
                deviceIdentityRef.current.category
              );
              cli.joinServer(server.id, passcode, loadoutRef.current.primaryId);
            }
          ),
          customWsUrl
        );
        customWsClientRef.current = customClient;
        customClient.connect();
      } else {
        wsClientRef.current?.joinServer(server.id, passcode, loadout.primaryId);
      }
    },
    [canRender3D, capabilities.websocketSupported, createMatchWsHandlers, loadout.primaryId]
  );

  const cleanupLanMatchToHub = useCallback((disconnectNotice: string | null, errorMsg: string | null) => {
    lanClientRef.current?.close();
    lanClientRef.current = null;
    lanHostTokenRef.current = null;
    lanUsingNativeBridgeRef.current = false;
    setLanRoom(null);
    setLanIsHost(false);
    setLanConnecting(false);
    setPaused(false);
    setShowInMatchSettings(false);
    setShowScoreboard(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    engineRef.current?.setMenuPreviewMap(selectedPreviewMapRef.current);
    setHubTab('local');
    setScreen('hub');
    if (disconnectNotice) setLanHostDisconnectedNotice(disconnectNotice);
    if (errorMsg) setLanError(errorMsg);
  }, []);

  const connectLanSocket = useCallback(
    (params: {
      ip: string;
      port: number;
      nickname: string;
      passcode?: string;
      hostToken?: string;
      allowSameMachineLoopbackRetry?: boolean;
    }): Promise<boolean> => {
      return new Promise((resolve) => {
        let settled = false;
        const settle = (val: boolean) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        };

        lanClientRef.current?.close();
        const client = new LanMultiplayerClient(
          params.ip,
          params.port,
          {
            nickname: params.nickname,
            leid: accountRef.current?.leid || null,
            weaponId: loadoutRef.current.primaryId,
            passcode: params.passcode,
            hostToken: params.hostToken,
          },
          {
            onLobbyJoined: ({ isHost, room }) => {
              setLanConnecting(false);
              setLanError(null);
              setLanHostDisconnectedNotice(null);
              setLanRoom(room);
              setLanIsHost(isHost);
              setSelectedPreviewMap(room.mapId);
              engineRef.current?.setMenuPreviewMap(room.mapId);
              settle(true);
            },
            onLobbyUpdate: (room) => {
              setLanRoom(room);
              setSelectedPreviewMap(room.mapId);
            },
            onMatchStarted: ({ room, playerId, spawn }) => {
              if (!engineRef.current) return;
              soundEngine.unlock();
              setLanRoom(room);
              setActiveServer(null);
              setKillFeed([]);
              setPaused(false);
              setShowInMatchSettings(false);
              setShowScoreboard(false);
              setNetworkNotice(null);
              setSelectedPreviewMap(room.mapId);
              setScreen('playing');
              const l = loadoutRef.current;
              engineRef.current.startOnlineMatch({
                mapId: room.mapId,
                playerId,
                spawn,
                loadout: [l.primaryId, l.secondaryId, l.meleeId],
                sendInput: client.sendInput,
                sendShoot: client.sendShoot,
                sendReload: client.sendReload,
              });
            },
            onReturnedToLobby: (room) => {
              setLanRoom(room);
              setPaused(false);
              setShowInMatchSettings(false);
              setShowScoreboard(false);
              if (document.pointerLockElement) {
                document.exitPointerLock?.();
              }
              engineRef.current?.setMenuPreviewMap(room.mapId);
              setHubTab('local');
              setScreen('hub');
            },
            onSnapshot: (snap, pingMs) => {
              engineRef.current?.applyOnlineSnapshot(snap, pingMs);
            },
            onKillFeed: (entry) => {
              setKillFeed((prev) => [entry, ...prev].slice(0, 6));
            },
            onHitConfirm: (headshot) => {
              engineRef.current?.notifyOnlineHit(headshot);
            },
            onTookDamage: () => {
              engineRef.current?.notifyOnlineDamaged();
            },
            onPingUpdate: (pingMs) => {
              setLanPingMs(pingMs);
            },
            onJoinError: (code, message) => {
              if (
                params.allowSameMachineLoopbackRetry &&
                params.ip !== '127.0.0.1' &&
                (code === 'HOST_UNREACHABLE' ||
                  code === 'CONNECTION_REFUSED' ||
                  code === 'NETWORK_TIMEOUT')
              ) {
                void connectLanSocket({
                  ...params,
                  ip: '127.0.0.1',
                  allowSameMachineLoopbackRetry: false,
                }).then(settle);
                return;
              }
              setLanConnecting(false);
              setLanError(message);
              settle(false);
            },
            onKicked: (reason) => {
              cleanupLanMatchToHub(null, reason || 'Removed from local server by host.');
              settle(false);
            },
            onHostDisconnected: (reason) => {
              cleanupLanMatchToHub(reason || 'HOST DISCONNECTED', null);
              settle(false);
            },
            onConnectionLost: () => {
              cleanupLanMatchToHub('HOST DISCONNECTED', null);
              settle(false);
            },
          }
        );

        lanClientRef.current = client;
        client.connect();
      });
    },
    [cleanupLanMatchToHub]
  );

  const handleStartLanHosting = useCallback(
    async (config: LanHostConfigInput): Promise<boolean> => {
      if (!capabilities.websocketSupported) {
        setLanError('WebSocket support is required for local multiplayer.');
        return false;
      }
      soundEngine.unlock();
      setLanConnecting(true);
      setLanError(null);
      setLanHostDisconnectedNotice(null);

      try {
        const nativeAndroid = getNativeAndroidHost();
        let startedRoom: LanRoomInfo;
        let hostToken: string;

        if (nativeAndroid) {
          const raw = nativeAndroid.startHosting(JSON.stringify(config));
          const parsed = JSON.parse(raw);
          if (!parsed?.ok || !parsed?.room) {
            setLanConnecting(false);
            setLanError(parsed?.error || 'Unable to start Android native LAN host.');
            return false;
          }
          lanUsingNativeBridgeRef.current = true;
          startedRoom = parsed.room as LanRoomInfo;
          hostToken = String(parsed.hostToken || '');
        } else {
          const res = await fetch('/device_server/api/local-lan/host/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders() },
            credentials: 'include',
            body: JSON.stringify(config),
          });
          const data = await res.json();
          if (!res.ok || !data?.room) {
            setLanConnecting(false);
            setLanError(data?.error || 'Unable to start local LAN host server.');
            return false;
          }
          lanUsingNativeBridgeRef.current = false;
          startedRoom = data.room as LanRoomInfo;
          hostToken = String(data.hostToken || '');
        }

        lanHostTokenRef.current = hostToken;
        return await connectLanSocket({
          ip: startedRoom.localIp,
          port: startedRoom.port,
          nickname: config.hostNickname,
          passcode: config.passcode,
          hostToken,
          allowSameMachineLoopbackRetry: true,
        });
      } catch {
        setLanConnecting(false);
        setLanError(
          'Local backend unreachable to bind port 7777. Run LEFPS locally (`npm run lan-host`) or use the Android Native Host app.'
        );
        return false;
      }
    },
    [capabilities.websocketSupported, connectLanSocket]
  );

  const handleConnectToLanIp = useCallback(
    async (params: {
      ip: string;
      port: number;
      passcode?: string;
      nickname: string;
    }): Promise<boolean> => {
      if (!capabilities.websocketSupported) {
        setLanError('WebSocket support is required for local multiplayer.');
        return false;
      }
      soundEngine.unlock();
      setLanConnecting(true);
      setLanError(null);
      setLanHostDisconnectedNotice(null);

      return await connectLanSocket({
        ip: params.ip,
        port: params.port,
        nickname: params.nickname,
        passcode: params.passcode,
        allowSameMachineLoopbackRetry: false,
      });
    },
    [capabilities.websocketSupported, connectLanSocket]
  );

  const handleLeaveOrEndLan = useCallback(() => {
    const token = lanHostTokenRef.current;
    const wasHost = lanIsHost;
    const usedNative = lanUsingNativeBridgeRef.current;

    if (wasHost) {
      lanClientRef.current?.hostEndServer();
      if (usedNative) {
        getNativeAndroidHost()?.stopHosting();
      } else if (token) {
        fetch('/device_server/api/local-lan/host/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostToken: token }),
        }).catch(() => {});
      }
    }

    cleanupLanMatchToHub(null, null);
  }, [cleanupLanMatchToHub, lanIsHost]);

  const handleHostReturnLanLobby = useCallback(() => {
    lanClientRef.current?.hostEndMatch();
  }, []);

  // Ensure local host cleans up if page unmounts
  useEffect(() => {
    return () => {
      lanClientRef.current?.close();
    };
  }, []);

  const handleLeaveMatch = useCallback(() => {
    if (lanRoomRef.current) {
      handleLeaveOrEndLan();
      return;
    }
    if (customWsClientRef.current) {
      customWsClientRef.current.leaveServer();
      customWsClientRef.current.close();
      customWsClientRef.current = null;
    } else if (activeServer) {
      wsClientRef.current?.leaveServer();
    }
    setActiveServer(null);
    setPaused(false);
    setShowInMatchSettings(false);
    setShowScoreboard(false);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    engineRef.current?.setMenuPreviewMap(selectedPreviewMap);
    setScreen('hub');

    if (accountRef.current || getAuthToken()) {
      fetch('/device_server/api/accounts/me', {
        headers: authHeaders(),
        credentials: 'include',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.account) setAccount(d.account);
        })
        .catch(() => {});
    }
  }, [activeServer, handleLeaveOrEndLan, selectedPreviewMap]);

  const handleAcceptInvite = useCallback(
    async (invite: ServerInviteItem) => {
      setInviteToast(null);
      try {
        const res = await fetch('/device_server/api/servers', { credentials: 'include' });
        const data = await res.json();
        const found = (data.servers || []).find(
          (s: MultiplayerServerInfo) => s.id === invite.serverId
        );
        if (!found) {
          setNetworkNotice('That server is no longer active.');
          void refreshInvites();
          return;
        }
        handleJoinOnlineServer(found);
      } catch {
        setNetworkNotice('Unable to connect to invited server.');
      }
    },
    [handleJoinOnlineServer, refreshInvites]
  );

  const handleChangeLoadout = (next: PlayerLoadout) => {
    setLoadout(next);
    savePlayerLoadout(next);
  };

  const handlePreviewMap = (mapId: MapId) => {
    setSelectedPreviewMap(mapId);
    engineRef.current?.setMenuPreviewMap(mapId);
  };

  const playerNameDisplay = account ? account.displayName : loadOfflineStats().guestName;

  const sharedInterfaceProps: SharedInterfaceProps = {
    identity: deviceIdentity,
    capabilities,
    account,
    playerNameDisplay,
    loadout,
    settings,
    selectedPreviewMap,
    hubTab,
    setHubTab,
    screen,
    setScreen,
    hud,
    killFeed,
    paused,
    showScoreboard,
    showInMatchSettings,
    engineRef,
    invites,
    activeServer,
    lastOfflineConfig,
    isFullscreen,
    lanRoom,
    lanIsHost,
    lanPingMs,
    lanConnecting,
    lanError,
    lanHostDisconnectedNotice,
    onDismissLanNotice: () => {
      setLanError(null);
      setLanHostDisconnectedNotice(null);
    },
    onStartLanHosting: handleStartLanHosting,
    onConnectToLanIp: handleConnectToLanIp,
    onLanHostStartMatch: () => {
      lanClientRef.current?.hostStartMatch();
    },
    onLanHostUpdateSettings: (patch: {
      mapId?: MapId;
      mode?: GameModeId;
      maxPlayers?: number;
      locked?: boolean;
      passcode?: string;
    }) => {
      lanClientRef.current?.hostUpdateSettings(patch);
    },
    onLanHostKickPlayer: (playerId: string) => {
      lanClientRef.current?.hostKickPlayer(playerId);
    },
    onLeaveOrEndLan: handleLeaveOrEndLan,
    onHostReturnLanLobby: handleHostReturnLanLobby,
    onQuickPlay: handleQuickPlay,
    onStartOffline: handleStartOffline,
    onJoinOnlineServer: handleJoinOnlineServer,
    onLeaveMatch: handleLeaveMatch,
    onAcceptInvite: handleAcceptInvite,
    onRefreshInvites: refreshInvites,
    onPreviewMap: handlePreviewMap,
    onChangeLoadout: handleChangeLoadout,
    onChangeSettings: setSettings,
    onAccountChanged: setAccount,
    onToggleFullscreen: toggleFullscreen,
    onPause: () => {
      setPaused(true);
      engineRef.current?.setPaused(true);
    },
    onResume: () => {
      setPaused(false);
      setShowInMatchSettings(false);
      engineRef.current?.setPaused(false);
    },
    onOpenInMatchSettings: () => setShowInMatchSettings(true),
    onCloseInMatchSettings: () => setShowInMatchSettings(false),
  };

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0B0E14] text-slate-100 select-none">
      {/* Persistent Isolated 3D WebGL Viewport */}
      <div ref={canvasContainerRef} className="fixed inset-0 z-0" />

      {/* LEFPS Official Boot Loading Screen */}
      {bootLoading && (
        <div className="fixed inset-0 z-[60] bg-[#0B0E14] flex flex-col items-center justify-center p-6">
          <div className="flex flex-col items-center gap-4 max-w-sm w-full">
            <LefpsBrandMark className="w-16 h-16" />
            <div className="text-center">
              <div className="text-[11px] font-bold tracking-[0.28em] text-amber-400 uppercase">
                LEGAME PRESENTS
              </div>
              <h1 className="font-display font-bold text-4xl text-white tracking-tight mt-0.5">
                LEFPS
              </h1>
              <p className="text-xs text-slate-400 mt-1 font-mono-num">
                {deviceIdentity.routePrefix} · {deviceIdentity.deviceLabel} ·{' '}
                {capabilities.performanceTier.toUpperCase()}
              </p>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-2">
              <div
                className="h-full bg-amber-500 transition-all duration-200"
                style={{ width: `${bootProgress}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 font-mono-num">
              Verifying Device Identity &amp; {FIREBASE_PROJECT_DISPLAY_NAME}...
            </div>
          </div>
        </div>
      )}

      {/* Live Invite / Error Toast */}
      {(inviteToast || networkNotice) && screen !== 'playing' && (
        <div className="fixed top-4 right-4 z-50 max-w-sm space-y-2">
          {inviteToast && (
            <div className="p-3.5 rounded-xl bg-[#121722] border border-amber-500/60 shadow-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-400">LEFPS SERVER INVITE</span>
                <button
                  type="button"
                  onClick={() => setInviteToast(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-slate-200">
                <strong>{inviteToast.fromDisplayName}</strong> invited you to{' '}
                <strong>{inviteToast.serverName}</strong>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleAcceptInvite(inviteToast)}
                  className="flex-1 py-1.5 rounded bg-amber-500 text-slate-950 font-semibold text-xs"
                >
                  Join Match
                </button>
                <button
                  type="button"
                  onClick={() => setInviteToast(null)}
                  className="px-3 py-1.5 rounded bg-slate-800 text-xs text-slate-300"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          {networkNotice && (
            <div className="p-3 rounded-xl bg-red-950/95 border border-red-500/50 text-xs text-red-100 flex items-center justify-between gap-3">
              <span>{networkNotice}</span>
              <button type="button" onClick={() => setNetworkNotice(null)} className="text-red-300">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Strictly render ONLY the verified device interface for the detected device identity */}
      {deviceIdentity.category === 'MOBILE' && <MobileInterface {...sharedInterfaceProps} />}
      {deviceIdentity.category === 'TABLET' && <TabletInterface {...sharedInterfaceProps} />}
      {deviceIdentity.category === 'LAPTOP' && <LaptopInterface {...sharedInterfaceProps} />}
      {deviceIdentity.category === 'OTHER' && <OtherInterface {...sharedInterfaceProps} />}
    </div>
  );
}
