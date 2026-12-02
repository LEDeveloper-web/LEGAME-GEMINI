import React from 'react';
import {
  AlertTriangle,
  Crosshair,
  Globe,
  HelpCircle,
  Keyboard,
  Laptop,
  Maximize2,
  Minimize2,
  Mouse,
  Play,
  Settings,
  Swords,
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

export const LaptopInterface: React.FC<SharedInterfaceProps> = ({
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
  const isCompactPortrait = capabilities.orientation === 'portrait' || capabilities.screenWidth < 768;

  const navItems: {
    id: HubTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    { id: 'singleplayer', label: 'Singleplayer', Icon: Swords },
    { id: 'local', label: 'Local LAN', Icon: Wifi },
    { id: 'online', label: 'Online Servers', Icon: Globe },
    { id: 'friends', label: 'Friends', Icon: Users, count: invites.length || undefined },
    { id: 'leaderboards', label: 'Leaderboards', Icon: Trophy },
    { id: 'inventory', label: 'Armory', Icon: Crosshair },
    { id: 'account', label: 'LEID Account', Icon: User },
    { id: 'settings', label: 'Settings', Icon: Settings },
    { id: 'about', label: 'About', Icon: HelpCircle },
  ];

  return (
    <>
      {screen === 'title' && (
        <div className="fixed inset-0 z-10 flex flex-col justify-between overflow-y-auto tactical-scroll p-5 sm:p-10 gap-6 bg-gradient-to-r from-[#0B0E14]/94 via-[#0B0E14]/55 to-transparent">
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold text-slate-300">
              <Laptop className="w-4 h-4 text-amber-400" />
              <span>LEGAME · LEFPS</span>
              <span className="px-2.5 py-0.5 rounded bg-[#121722] border border-white/15 font-mono-num text-[11px] text-amber-300">
                /laptop/ · {identity.os} · {capabilities.performanceTier.toUpperCase()}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="px-3 py-1.5 rounded-lg bg-[#121722] border border-white/15 text-xs text-slate-200 hover:text-white flex items-center gap-1.5"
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
                className="px-3.5 py-1.5 rounded-lg bg-[#121722] border border-white/15 text-xs text-white hover:border-amber-500/60"
              >
                {account ? `${account.displayName} · ${account.leid}` : 'Sign In / LEID'}
              </button>
            </div>
          </div>

          <div className="max-w-xl space-y-5 my-auto">
            <div className="flex items-center gap-4">
              <LefpsBrandMark className="w-14 h-14 sm:w-16 sm:h-16" />
              <div>
                <div className="text-xs font-bold tracking-widest text-amber-400 uppercase">
                  LEGAME Desktop &amp; Laptop Tactical FPS
                </div>
                <h1 className="font-display font-bold text-4xl sm:text-6xl text-white tracking-tight leading-none">
                  LEFPS
                </h1>
              </div>
            </div>

            {!canRender3D ? (
              <div className="p-4 rounded-xl bg-amber-950/75 border border-amber-500/50 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4" />
                  <span>WebGL 3D Hardware Disabled ({identity.os})</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Your PC/Laptop stays on /laptop/, while 3D rendering is disabled in this browser.
                  Enable hardware acceleration / WebGL to deploy into 3D matches, or use Server
                  Browser, LEID Account, and Leaderboards below.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-300 leading-relaxed max-w-md">
                Pointer-lock precision ({capabilities.performanceTier.toUpperCase()} tier,{' '}
                {settings.graphics.quality} graphics), keyboard &amp; mouse combat, Wi-Fi LAN
                hosting, and unified LEID global multiplayer.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className="px-7 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base flex items-center gap-2 transition-colors shadow-lg"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>PLAY LEFPS</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  setScreen('hub');
                }}
                className="px-5 py-3.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-white/15 text-white font-semibold text-sm"
              >
                Operations Hub
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  setHubTab('online');
                  setScreen('hub');
                }}
                className="px-5 py-3.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-white/15 text-slate-200 font-semibold text-sm"
              >
                Server Browser
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono-num shrink-0">
            <span>WASD Move · Mouse Aim · LMB Fire · RMB ADS · 1/2/3 Swap · R Reload · Tab Scoreboard · Esc Pause</span>
            <span>
              {identity.browserInfo} · WebGL2:{capabilities.webgl2Supported ? 'OK' : 'NO'} ·{' '}
              {settings.graphics.quality}
            </span>
          </div>
        </div>
      )}

      {screen === 'hub' && (
        <div className="fixed inset-0 z-10 flex flex-col bg-[#0B0E14]/86">
          {/* Desktop Command Top Bar */}
          <header className="h-14 shrink-0 border-b border-white/10 bg-[#0B0E14]/95 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setScreen('title')}
                className="flex items-center gap-2 text-left shrink-0"
              >
                <LefpsBrandMark className="w-7 h-7" />
                <span className="font-display font-bold text-lg text-white tracking-tight">
                  LEFPS
                </span>
              </button>
              <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded bg-[#121722] border border-white/10 text-[11px] font-mono-num text-amber-300 items-center gap-1.5">
                <Laptop className="w-3.5 h-3.5" />
                <span>/laptop/ · {identity.os}</span>
              </span>
              <span className="hidden lg:inline-flex items-center gap-2 text-[11px] font-mono-num text-slate-400">
                <Keyboard className="w-3.5 h-3.5 text-slate-500" />
                <Mouse className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {settings.graphics.quality} ({capabilities.performanceTier.toUpperCase()})
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onToggleFullscreen}
                title="Toggle Fullscreen"
                className="p-2 rounded-lg bg-[#121722] border border-white/15 text-slate-300 hover:text-white"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Quick Play</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHubTab('account')}
                className="px-3 py-1.5 rounded-lg bg-[#121722] border border-white/15 hover:border-amber-500/50 text-xs flex items-center gap-2"
              >
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-slate-950"
                  style={{ backgroundColor: account?.avatarColor || '#64748B' }}
                >
                  {account ? account.avatarInitials : 'G'}
                </span>
                <span className="font-medium text-white max-w-[120px] truncate">
                  {playerNameDisplay}
                </span>
                {account && (
                  <span className="font-mono-num text-amber-400">{account.leid}</span>
                )}
              </button>
            </div>
          </header>

          <div className={`flex-1 min-h-0 flex ${isCompactPortrait ? 'flex-col' : 'flex-row'}`}>
            <nav
              className={`shrink-0 bg-[#0B0E14]/92 border-white/10 flex gap-1 ${
                isCompactPortrait
                  ? 'flex-row overflow-x-auto no-scrollbar whitespace-nowrap border-b p-2'
                  : 'w-60 flex-col border-r p-3 overflow-y-auto tactical-scroll'
              }`}
            >
              {navItems.map(({ id, label, Icon, count }) => {
                const active = hubTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setHubTab(id)}
                    className={`shrink-0 whitespace-nowrap flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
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

            <main className="flex-1 min-w-0 overflow-y-auto tactical-scroll p-3.5 sm:p-6">
              <div className="max-w-6xl mx-auto space-y-4">
                {!canRender3D && (
                  <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 p-4 text-xs text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      WebGL is unavailable on this desktop browser. 3D combat is disabled while
                      LEID account, leaderboards, friends, and server management remain online.
                    </span>
                  </div>
                )}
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
                    deviceCategory="LAPTOP"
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
                    deviceCategory="LAPTOP"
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
                    deviceCategory="LAPTOP"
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
            isTouchDevice={false}
            deviceCategory="LAPTOP"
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
                    LEFPS · Desktop In-Match Settings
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
