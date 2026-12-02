import React from 'react';
import {
  AlertTriangle,
  Crosshair,
  Globe,
  HelpCircle,
  Maximize2,
  Minimize2,
  Play,
  Settings,
  Swords,
  Tablet,
  Trophy,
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

export const TabletInterface: React.FC<SharedInterfaceProps> = ({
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
  const isLandscape = capabilities.orientation === 'landscape';

  const navItems: {
    id: HubTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    { id: 'singleplayer', label: 'Singleplayer', Icon: Swords },
    { id: 'local', label: 'Hotspot / LAN', Icon: Wifi },
    { id: 'online', label: 'Online Servers', Icon: Globe },
    { id: 'friends', label: 'Friends', Icon: Users, count: invites.length || undefined },
    { id: 'leaderboards', label: 'Leaderboards', Icon: Trophy },
    { id: 'inventory', label: 'Armory', Icon: Crosshair },
    { id: 'account', label: 'LEID Account', Icon: User },
    { id: 'settings', label: 'HUD & Settings', Icon: Settings },
    { id: 'about', label: 'About', Icon: HelpCircle },
  ];

  return (
    <>
      {screen === 'title' && (
        <div className="fixed inset-0 z-10 flex flex-col justify-between overflow-y-auto tactical-scroll p-5 sm:p-8 gap-5 bg-gradient-to-r from-[#0B0E14]/92 via-[#0B0E14]/60 to-transparent">
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Tablet className="w-4 h-4 text-sky-400" />
              <span>LEFPS · TABLET</span>
              <span className="px-2 py-0.5 rounded bg-[#121722] border border-sky-500/30 font-mono-num text-[11px] text-sky-300">
                {capabilities.orientation.toUpperCase()} · {identity.os}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="px-3 py-2 rounded-lg bg-[#121722] border border-white/15 text-xs text-slate-200 flex items-center gap-1.5"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHubTab('account');
                  setScreen('hub');
                }}
                className="px-3.5 py-2 rounded-lg bg-[#121722] border border-white/15 text-xs text-white"
              >
                {account ? `${account.displayName} · ${account.leid}` : 'Sign In / LEID'}
              </button>
            </div>
          </div>

          <div className="max-w-lg space-y-5 my-auto">
            <div className="flex items-center gap-4">
              <LefpsBrandMark className="w-14 h-14 sm:w-16 sm:h-16" />
              <div>
                <div className="text-xs font-bold tracking-widest text-amber-400 uppercase">
                  LEGAME Tablet Tactical Edition
                </div>
                <h1 className="font-display font-bold text-5xl sm:text-6xl text-white tracking-tight leading-none">
                  LEFPS
                </h1>
              </div>
            </div>

            {!canRender3D ? (
              <div className="p-4 rounded-xl bg-amber-950/75 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  WebGL 3D rendering is unavailable in this tablet browser. LEID account, servers,
                  friends, and rankings remain active in the Hub.
                </span>
              </div>
            ) : (
              <p className="text-sm text-slate-300 leading-relaxed">
                Tablet-scaled {capabilities.performanceTier.toUpperCase()} profile with enlarged 1.2x
                touch controls, {capabilities.orientation} adaptive layout, and unified LEID progression.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className="px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base flex items-center gap-2 shadow-lg"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>DEPLOY TABLET</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  setScreen('hub');
                }}
                className="px-5 py-3.5 rounded-xl bg-[#121722] border border-white/15 text-white font-semibold text-sm"
              >
                Operations Hub
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  setHubTab('settings');
                  setScreen('hub');
                }}
                className="px-5 py-3.5 rounded-xl bg-[#121722] border border-white/15 text-slate-200 font-semibold text-sm"
              >
                Touch HUD Layout
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-slate-400 shrink-0">
            <span>Expanded Tablet Stick · Dual-Thumb Touch · {capabilities.gamepadSupported ? 'Gamepad Ready' : 'Touch Ready'}</span>
            <span>{settings.graphics.quality} GFX · {capabilities.screenWidth}x{capabilities.screenHeight}</span>
          </div>
        </div>
      )}

      {screen === 'hub' && (
        <div className="fixed inset-0 z-10 flex flex-col bg-[#0B0E14]/88">
          <header className="h-14 shrink-0 border-b border-white/10 bg-[#0B0E14] px-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setScreen('title')}
                className="flex items-center gap-2"
              >
                <LefpsBrandMark className="w-7 h-7" />
                <span className="font-display font-bold text-lg text-white">LEFPS</span>
              </button>
              <span className="px-2 py-0.5 rounded bg-sky-950/70 border border-sky-500/30 text-[11px] font-mono-num text-sky-300 flex items-center gap-1.5">
                <Tablet className="w-3.5 h-3.5" />
                <span>/table/ · {capabilities.orientation}</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="p-2 rounded-lg bg-[#121722] border border-white/15 text-slate-300"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Quick Play</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHubTab('account')}
                className="px-3 py-1.5 rounded-lg bg-[#121722] border border-white/15 text-xs flex items-center gap-2"
              >
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-slate-950"
                  style={{ backgroundColor: account?.avatarColor || '#64748B' }}
                >
                  {account ? account.avatarInitials : 'G'}
                </span>
                <span className="font-medium text-white max-w-[100px] truncate">{playerNameDisplay}</span>
              </button>
            </div>
          </header>

          {/* Orientation-adaptive body: left rail in landscape, single-row horizontal scroll strip in portrait */}
          <div className={`flex-1 min-h-0 flex ${isLandscape ? 'flex-row' : 'flex-col'}`}>
            <nav
              className={`shrink-0 bg-[#0B0E14]/95 border-white/10 p-2 flex gap-1.5 ${
                isLandscape
                  ? 'w-52 flex-col border-r overflow-y-auto tactical-scroll'
                  : 'flex-row overflow-x-auto no-scrollbar whitespace-nowrap border-b'
              }`}
            >
              {navItems.map(({ id, label, Icon, count }) => {
                const active = hubTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setHubTab(id)}
                    className={`shrink-0 whitespace-nowrap min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </span>
                    {count !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num ${
                          active ? 'bg-slate-950 text-amber-400' : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <main className="flex-1 min-w-0 overflow-y-auto tactical-scroll p-4 sm:p-5">
              <div className="max-w-5xl mx-auto">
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
                    deviceCategory="TABLET"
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
                    deviceCategory="TABLET"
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
                    deviceCategory="TABLET"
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
            </main>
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
            deviceCategory="TABLET"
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
                    LEFPS · Tablet Settings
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
