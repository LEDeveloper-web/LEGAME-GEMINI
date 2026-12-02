import type React from 'react';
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
} from '../../shared/types.ts';
import type { PlayerLoadout } from '../accounts/sessionStore.ts';
import type { OfflineMatchConfig } from '../bots/offlineMatchSim.ts';
import type { FpsGameEngine, HudSnapshot } from '../engine/fpsEngine.ts';
import type { LanHostConfigInput } from '../network/lanSessionTypes.ts';

export type AppScreen = 'title' | 'hub' | 'playing';
export type HubTab =
  | 'singleplayer'
  | 'local'
  | 'online'
  | 'friends'
  | 'leaderboards'
  | 'inventory'
  | 'account'
  | 'settings'
  | 'about';

export interface SharedInterfaceProps {
  identity: DeviceIdentity;
  capabilities: HardwareCapabilities;
  account: AccountProfile | null;
  playerNameDisplay: string;
  loadout: PlayerLoadout;
  settings: GameSettings;
  selectedPreviewMap: MapId;
  hubTab: HubTab;
  setHubTab: (tab: HubTab) => void;
  screen: AppScreen;
  setScreen: (screen: AppScreen) => void;
  hud: HudSnapshot;
  killFeed: KillFeedEntry[];
  paused: boolean;
  showScoreboard: boolean;
  showInMatchSettings: boolean;
  engineRef: React.RefObject<FpsGameEngine | null>;
  invites: ServerInviteItem[];
  activeServer: MultiplayerServerInfo | null;
  lastOfflineConfig: OfflineMatchConfig | null;
  isFullscreen: boolean;
  lanRoom: LanRoomInfo | null;
  lanIsHost: boolean;
  lanPingMs: number;
  lanConnecting: boolean;
  lanError: string | null;
  lanHostDisconnectedNotice: string | null;
  onDismissLanNotice: () => void;
  onStartLanHosting: (config: LanHostConfigInput) => Promise<boolean>;
  onConnectToLanIp: (params: {
    ip: string;
    port: number;
    passcode?: string;
    nickname: string;
  }) => Promise<boolean>;
  onLanHostStartMatch: () => void;
  onLanHostUpdateSettings: (patch: {
    mapId?: MapId;
    mode?: GameModeId;
    maxPlayers?: number;
    locked?: boolean;
    passcode?: string;
  }) => void;
  onLanHostKickPlayer: (playerId: string) => void;
  onLeaveOrEndLan: () => void;
  onHostReturnLanLobby: () => void;
  onQuickPlay: () => void;
  onStartOffline: (config: OfflineMatchConfig) => void;
  onJoinOnlineServer: (
    server: MultiplayerServerInfo,
    passcode?: string,
    customWsUrl?: string
  ) => void;
  onLeaveMatch: () => void;
  onAcceptInvite: (invite: ServerInviteItem) => void;
  onRefreshInvites: () => void;
  onPreviewMap: (mapId: MapId) => void;
  onChangeLoadout: (next: PlayerLoadout) => void;
  onChangeSettings: (next: GameSettings) => void;
  onAccountChanged: (acc: AccountProfile | null) => void;
  onToggleFullscreen: () => void;
  onPause: () => void;
  onResume: () => void;
  onOpenInMatchSettings: () => void;
  onCloseInMatchSettings: () => void;
}
