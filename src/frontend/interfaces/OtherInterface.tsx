import React from 'react';
import {
  AlertTriangle,
  Crosshair,
  Gamepad2,
  Globe,
  HelpCircle,
  Maximize2,
  Minimize2,
  Play,
  Settings,
  Swords,
  Trophy,
  Tv,
  User,
  Users,
  Wifi,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine.ts';
import { AboutPanel } from '../ui/AboutPanel.tsx';
import { AccountPanel } from '../ui/AccountPanel.tsx';
import { FriendsPanel } from '../ui/FriendsPanel.tsx';
import { InGameHud } from '../ui/InGameHud.tsx';
import { InventoryPanel } from '../ui/InventoryPanel.tsx';
import { LeaderboardsPanel } from '../ui/LeaderboardsPanel.tsx';
import { LocalMultiplayerPanel } from '../ui/LocalMultiplayerPanel.tsx';
import { MultiplayerPanels } from '../ui/MultiplayerPanels.tsx';
import { SettingsPanel } from '../ui/SettingsPanel.tsx';
import { SingleplayerPanel } from '../ui/SingleplayerPanel.tsx';
import { LefpsBrandMark } from './LefpsBrandMark.tsx';
import type { HubTab, SharedInterfaceProps } from './types.ts';

export const OtherInterface: React.FC<SharedInterfaceProps> = ({
  identity,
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
  onDismissLanNotice,
  onStartLanHosting,
  onConnectToLanIp,
  onLanHostStartMatch,
  onLanHostUpdateSettings,
  onLanHostKickPlayer,
  onLeaveOrEndLan,
  onHostReturnLanLobby,
  onQuickPlay,
  onStartOffline,
  onJoinOnlineServer,
  onLeaveMatch,
  onAcceptInvite,
  onRefreshInvites,
  onPreviewMap,
  onChangeLoadout,
  onChangeSettings,
  onAccountChanged,
  onToggleFullscreen,
  onPause,
  onResume,
  onOpenInMatchSettings,
  onCloseInMatchSettings,
}) => {
  const canRender3D = capabilities.webglSupported || capabilities.webgl2Supported;

  const tiles: {
    id: HubTab;
    label: string;
    subtitle: string;
    Icon: React.ComponentType<{ className?: string }>;
    requires3D?: boolean;
  }[] = [
    { id: 'singleplayer', label: 'Singleplayer', subtitle: 'Bot Skirmish & Maps', Icon: Swords, requires3D: true },
    { id: 'local', label: 'Local LAN', subtitle: 'Wi-Fi / Hotspot Room', Icon: Wifi, requires3D: true },
    { id: 'online', label: 'Server Browser', subtitle: 'Browse Global Rooms', Icon: Globe },
    { id: 'friends', label: 'Friends', subtitle: `${invites.length} Invites`, Icon: Users },
    { id: 'leaderboards', label: 'Leaderboards', subtitle: 'Global Rankings', Icon: Trophy },
    { id: 'inventory', label: 'Armory', subtitle: 'Weapons & Loadout', Icon: Crosshair },
    { id: 'account', label: 'LEID Account', subtitle: account ? account.leid : 'Sign In', Icon: User },
    { id: 'settings', label: 'Capabilities', subtitle: `${capabilities.performanceTier.toUpperCase()} Tier`, Icon: Settings },
    { id: 'about', label: 'About', subtitle: 'LEGAME / LEFPS', Icon: HelpCircle },
  ];

  return (
    <>
      {screen === 'title' && (
        <div className="fixed inset-0 z-10 flex flex-col justify-between overflow-y-auto tactical-scroll p-5 sm:p-8 gap-6 bg-[#0B0E14]/92">
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm font-semibold text-slate-200">
              <Tv className="w-5 h-5 text-purple-400" />
              <span>LEFPS · ADAPTIVE CONSOLE / TV / OTHER</span>
              <span className="px-2.5 py-0.5 rounded bg-[#121722] border border-purple-500/40 font-mono-num text-xs text-purple-300">
                /other/ · {identity.deviceLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="px-4 py-2 rounded-xl bg-[#121722] border border-white/20 text-xs sm:text-sm text-white flex items-center gap-2 focus:ring-2 focus:ring-amber-400"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>
          </div>

          <div className="max-w-2xl space-y-5 my-auto">
            <div className="flex items-center gap-4 sm:gap-5">
              <LefpsBrandMark className="w-14 h-14 sm:w-16 sm:h-16" />
              <div>
                <div className="text-xs font-bold tracking-widest text-purple-300 uppercase">
                  LEGAME Adaptive Compatibility Interface
                </div>
                <h1 className="font-display font-bold text-4xl sm:text-6xl text-white tracking-tight leading-none">
                  LEFPS
                </h1>
              </div>
            </div>

            {!canRender3D ? (
              <div className="p-5 rounded-xl bg-amber-950/75 border border-amber-500/50 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-semibold text-base">
                  <AlertTriangle className="w-5 h-5" />
                  <span>Non-3D Compatibility Mode Active</span>
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  WebGL 3D rendering is unavailable on this display/browser. Use D-pad, keyboard
                  arrows, gamepad, or touch to browse servers, manage your unified LEID account,
                  and view leaderboards.
                </p>
              </div>
            ) : (
              <p className="text-base text-slate-200 leading-relaxed">
                Adaptive large-tile interface for {identity.deviceLabel} ({capabilities.screenWidth}x
                {capabilities.screenHeight}) with D-pad/gamepad focus navigation and unified LEID.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4">
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className="px-8 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 focus:ring-4 focus:ring-white text-slate-950 font-display font-bold text-lg flex items-center gap-2.5"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>LAUNCH 3D MATCH</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  setHubTab(canRender3D ? 'singleplayer' : 'online');
                  setScreen('hub');
                }}
                className="px-7 py-4 rounded-xl bg-[#121722] hover:bg-slate-800 focus:ring-4 focus:ring-amber-400 border border-white/20 text-white font-semibold text-base"
              >
                Open Adaptive Hub
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-slate-400">
            <span className="flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-purple-400" />
              <span>
                WebGL2: {capabilities.webgl2Supported ? 'Yes' : 'No'} · WebGPU:{' '}
                {capabilities.webgpuSupported ? 'Yes' : 'No'} · WebSocket:{' '}
                {capabilities.websocketSupported ? 'Yes' : 'No'} · Gamepad:{' '}
                {capabilities.gamepadSupported ? 'Supported' : 'No'}
              </span>
            </span>
            <span>{identity.os} · {capabilities.performanceTier.toUpperCase()}</span>
          </div>
        </div>
      )}

      {screen === 'hub' && (
        <div className="fixed inset-0 z-10 flex flex-col bg-[#0B0E14]/94">
          <header className="h-14 sm:h-16 shrink-0 border-b border-white/15 bg-[#0B0E14] px-3 sm:px-6 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setScreen('title')}
                className="flex items-center gap-2 focus:ring-2 focus:ring-amber-400 rounded-lg px-1 shrink-0"
              >
                <LefpsBrandMark className="w-7 h-7 sm:w-8 sm:h-8" />
                <span className="font-display font-bold text-lg sm:text-xl text-white">LEFPS</span>
              </button>
              <span className="hidden sm:inline-block px-2.5 py-1 rounded bg-purple-950/70 border border-purple-500/40 text-xs font-mono-num text-purple-300 truncate">
                /other/ · {identity.deviceLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <span className="text-xs font-mono-num text-slate-300 max-w-[120px] truncate">
                {playerNameDisplay} {account ? `(${account.leid})` : ''}
              </span>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="px-3 py-2 rounded-xl bg-[#121722] border border-white/20 text-xs text-white focus:ring-2 focus:ring-amber-400"
              >
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              </button>
            </div>
          </header>

          <div className="flex-1 min-h-0 overflow-y-auto tactical-scroll p-3.5 sm:p-6 space-y-5">
            {/* Large Focus-Friendly Tile Navigation for D-pad / Gamepad / Touch / Mouse */}
            <div className="max-w-6xl mx-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {tiles.map(({ id, label, subtitle, Icon, requires3D }) => {
                const active = hubTab === id;
                const disabled3D = requires3D && !canRender3D;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setHubTab(id)}
                    className={`p-4 rounded-xl border text-left transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-[#121722] text-white border-white/15 hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <Icon className="w-5 h-5" />
                      {disabled3D && (
                        <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-black/25">
                          No WebGL
                        </span>
                      )}
                    </div>
                    <div className="font-display font-bold text-sm">{label}</div>
                    <div className={`text-[11px] ${active ? 'text-slate-900' : 'text-slate-400'}`}>
                      {subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="max-w-6xl mx-auto">
              {hubTab === 'singleplayer' && (
                <SingleplayerPanel
                  playerName={playerNameDisplay}
                  loadout={loadout}
                  selectedMapId={selectedPreviewMap}
                  onSelectMap={onPreviewMap}
                  onStartOffline={onStartOffline}
                />
              )}
              {hubTab === 'local' && (
                <LocalMultiplayerPanel
                  account={account}
                  deviceCategory="OTHER"
                  lanRoom={lanRoom}
                  lanIsHost={lanIsHost}
                  lanPingMs={lanPingMs}
                  lanConnecting={lanConnecting}
                  lanError={lanError}
                  lanHostDisconnectedNotice={lanHostDisconnectedNotice}
                  onDismissNotice={onDismissLanNotice}
                  onPreviewMap={onPreviewMap}
                  onBackToMenu={() => setHubTab('singleplayer')}
                  onStartHosting={onStartLanHosting}
                  onConnectToIp={onConnectToLanIp}
                  onHostStartMatch={onLanHostStartMatch}
                  onHostUpdateSettings={onLanHostUpdateSettings}
                  onHostKickPlayer={onLanHostKickPlayer}
                  onLeaveOrEndLan={onLeaveOrEndLan}
                />
              )}
              {hubTab === 'online' && (
                <MultiplayerPanels
                  mode="online"
                  account={account}
                  preferredRegion={settings.network.preferredRegion}
                  deviceCategory="OTHER"
                  onJoinOnlineServer={onJoinOnlineServer}
                  onOpenAccount={() => setHubTab('account')}
                  onPreviewMap={onPreviewMap}
                />
              )}
              {hubTab === 'friends' && (
                <FriendsPanel
                  account={account}
                  activeServer={activeServer}
                  invites={invites}
                  onAcceptInvite={onAcceptInvite}
                  onRefreshInvites={onRefreshInvites}
                  onOpenAccount={() => setHubTab('account')}
                />
              )}
              {hubTab === 'leaderboards' && (
                <LeaderboardsPanel
                  account={account}
                  preferredRegion={settings.network.preferredRegion}
                />
              )}
              {hubTab === 'inventory' && (
                <InventoryPanel loadout={loadout} onChangeLoadout={onChangeLoadout} />
              )}
              {hubTab === 'account' && (
                <AccountPanel
                  account={account}
                  preferredRegion={settings.network.preferredRegion}
                  deviceCategory="OTHER"
                  onAccountChanged={onAccountChanged}
                />
              )}
              {hubTab === 'settings' && (
                <SettingsPanel
                  settings={settings}
                  deviceIdentity={identity}
                  capabilities={capabilities}
                  onChangeSettings={onChangeSettings}
                />
              )}
              {hubTab === 'about' && <AboutPanel />}
            </div>
          </div>
        </div>
      )}

      {screen === 'playing' && (
        <>
          <InGameHud
            hud={hud}
            killFeed={killFeed}
            settings={settings}
            paused={paused}
            showScoreboard={showScoreboard}
            isTouchDevice={capabilities.touchSupported}
            deviceCategory="OTHER"
            isFullscreen={isFullscreen}
            onToggleFullscreen={onToggleFullscreen}
            engineRef={engineRef}
            onResume={onResume}
            onPause={onPause}
            onLeaveMatch={onLeaveMatch}
            onRestartOffline={
              lastOfflineConfig && !activeServer && !lanRoom
                ? () => onStartOffline(lastOfflineConfig)
                : undefined
            }
            onOpenSettings={onOpenInMatchSettings}
            lanRoom={lanRoom}
            lanIsHost={lanIsHost}
            lanPingMs={lanPingMs}
            onHostReturnLobby={onHostReturnLanLobby}
          />
          {paused && showInMatchSettings && (
            <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/85 p-3 sm:p-4 overflow-y-auto tactical-scroll">
              <div className="w-full max-w-4xl space-y-3 my-auto">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-lg text-white">
                    LEFPS · Adaptive Settings
                  </h3>
                  <button
                    type="button"
                    onClick={onCloseInMatchSettings}
                    className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs"
                  >
                    Back to Pause Menu
                  </button>
                </div>
                <SettingsPanel
                  settings={settings}
                  deviceIdentity={identity}
                  capabilities={capabilities}
                  onChangeSettings={onChangeSettings}
                />
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
};
