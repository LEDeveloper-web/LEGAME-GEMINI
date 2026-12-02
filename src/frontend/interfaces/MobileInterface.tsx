import React, { useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Globe,
  HelpCircle,
  Menu,
  Play,
  Settings,
  Smartphone,
  Swords,
  Trophy,
  User,
  Users,
  Wifi,
  X,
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

export const MobileInterface: React.FC<SharedInterfaceProps> = ({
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
  const [moreOpen, setMoreOpen] = useState(false);
  const canRender3D = capabilities.webglSupported || capabilities.webgl2Supported;
  const isLandscape = capabilities.orientation === 'landscape' || capabilities.screenHeight <= 500;

  const primaryTabs: {
    id: HubTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'singleplayer', label: 'Play', Icon: Swords },
    { id: 'local', label: 'LAN', Icon: Wifi },
    { id: 'online', label: 'Online', Icon: Globe },
    { id: 'friends', label: 'Friends', Icon: Users, badge: invites.length || undefined },
    { id: 'account', label: 'LEID', Icon: User },
  ];

  const secondaryTabs: {
    id: HubTab;
    label: string;
    shortLabel: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'inventory', label: 'Armory & Loadout', shortLabel: 'Armory', Icon: Crosshair },
    { id: 'leaderboards', label: 'Global Ranks', shortLabel: 'Ranks', Icon: Trophy },
    { id: 'settings', label: 'Touch & Graphics Settings', shortLabel: 'Settings', Icon: Settings },
    { id: 'about', label: 'About LEFPS', shortLabel: 'About', Icon: HelpCircle },
  ];

  const selectHubTab = (tab: HubTab) => {
    setHubTab(tab);
    setMoreOpen(false);
  };

  return (
    <>
      {screen === 'title' && (
        <div
          className={`fixed inset-0 z-10 flex flex-col justify-between overflow-y-auto tactical-scroll safe-pt safe-pb bg-gradient-to-b from-[#0B0E14]/92 via-[#0B0E14]/70 to-[#0B0E14]/95 ${
            isLandscape ? 'p-4 gap-3' : 'p-4 pb-6 gap-4'
          }`}
        >
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              <span>LEFPS · MOBILE ({capabilities.orientation.toUpperCase()})</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setHubTab('account');
                setScreen('hub');
              }}
              className="px-3 py-2 min-h-[40px] rounded-lg bg-[#121722] border border-white/15 text-xs font-medium text-white whitespace-nowrap"
            >
              {account ? account.displayName : 'LEID Sign In'}
            </button>
          </div>

          <div className={`my-auto ${isLandscape ? 'grid grid-cols-1 md:grid-cols-2 items-center gap-4' : 'space-y-4'}`}>
            <div className="space-y-3">
              <div className="flex items-center gap-3.5">
                <LefpsBrandMark className={isLandscape ? 'w-12 h-12' : 'w-14 h-14'} />
                <div>
                  <div className="text-[11px] font-bold tracking-[0.22em] text-amber-400 uppercase">
                    LEGAME Mobile Tactical FPS
                  </div>
                  <h1
                    className={`font-display font-bold text-white tracking-tight leading-none ${
                      isLandscape ? 'text-4xl' : 'text-5xl'
                    }`}
                  >
                    LEFPS
                  </h1>
                </div>
              </div>

              {!canRender3D ? (
                <div className="p-3 rounded-xl bg-amber-950/75 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    WebGL 3D rendering is unavailable in this mobile browser. Your LEID profile,
                    server browser, friends, and rankings remain available in the Hub.
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed max-w-md">
                  Touch-optimized {capabilities.performanceTier.toUpperCase()} profile ({identity.os})
                  with virtual thumbstick, touch firing, LAN hotspot play, and unified LEID progression.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className={`w-full rounded-xl bg-amber-500 active:bg-amber-400 text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2 shadow-lg ${
                    isLandscape ? 'py-3' : 'py-4'
                  }`}
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>QUICK DEPLOY</span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    setHubTab('singleplayer');
                    setScreen('hub');
                  }}
                  className="py-3 min-h-[44px] rounded-xl bg-[#121722] border border-white/15 text-xs font-semibold text-white"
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
                  className="py-3 min-h-[44px] rounded-xl bg-[#121722] border border-white/15 text-xs font-semibold text-slate-200"
                >
                  Server Browser
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-slate-400 shrink-0">
            <span>Virtual Stick · Swipe Look · Touch Fire</span>
            <span>{settings.graphics.quality} GFX</span>
          </div>
        </div>
      )}

      {screen === 'hub' && (
        <div className="fixed inset-0 z-10 flex flex-col bg-[#0B0E14]/90">
          {/* Compact Mobile Header */}
          <header
            className={`shrink-0 px-3 border-b border-white/10 bg-[#0B0E14] flex items-center justify-between gap-2 ${
              isLandscape ? 'h-11' : 'h-12'
            }`}
          >
            <button
              type="button"
              onClick={() => setScreen('title')}
              className="flex items-center gap-2 shrink-0"
            >
              <LefpsBrandMark className="w-6 h-6" />
              <span className="font-display font-bold text-base text-white">LEFPS</span>
              <span className="text-[10px] font-mono-num text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/30">
                {isLandscape ? 'LAND' : 'PORT'}
              </span>
            </button>

            <div className="flex items-center gap-2">
              {canRender3D && (
                <button
                  type="button"
                  onClick={onQuickPlay}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-xs flex items-center gap-1"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => selectHubTab('account')}
                className="px-2 py-1 rounded-lg bg-[#121722] border border-white/15 flex items-center gap-1.5 text-[11px]"
              >
                <span
                  className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold text-slate-950"
                  style={{ backgroundColor: account?.avatarColor || '#64748B' }}
                >
                  {account ? account.avatarInitials : 'G'}
                </span>
                <span className="max-w-[70px] truncate text-white">{playerNameDisplay}</span>
              </button>
            </div>
          </header>

          {/* Orientation-adaptive body: left icon rail in Landscape, scrollable content + bottom tab bar in Portrait */}
          <div className={`flex-1 min-h-0 flex ${isLandscape ? 'flex-row' : 'flex-col'}`}>
            {isLandscape && (
              <nav className="w-20 shrink-0 border-r border-white/10 bg-[#0B0E14] py-1.5 px-1 flex flex-col gap-1 overflow-y-auto no-scrollbar">
                {[
                  ...primaryTabs,
                  ...secondaryTabs.map((t) => ({
                    id: t.id,
                    label: t.shortLabel,
                    Icon: t.Icon,
                    badge: undefined as number | undefined,
                  })),
                ].map(({ id, label, Icon, badge }) => {
                    const active = hubTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => selectHubTab(id)}
                        className={`relative shrink-0 min-h-[44px] py-1.5 px-1 rounded-lg flex flex-col items-center justify-center text-[10px] font-semibold transition-colors ${
                          active
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4 mb-0.5" />
                        <span className="truncate max-w-full">{label}</span>
                        {badge !== undefined && (
                          <span className="absolute top-1 right-2 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold">
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  }
                )}
              </nav>
            )}

            {/* Scrollable Mobile Content */}
            <main className={`flex-1 min-w-0 min-h-0 overflow-y-auto tactical-scroll p-3 ${isLandscape ? 'pb-4' : 'pb-6'}`}>
            <div className="space-y-3">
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
                  deviceCategory="MOBILE"
                  lanRoom={lanRoom}
                  lanIsHost={lanIsHost}
                  lanPingMs={lanPingMs}
                  lanConnecting={lanConnecting}
                  lanError={lanError}
                  lanHostDisconnectedNotice={lanHostDisconnectedNotice}
                  onDismissNotice={onDismissLanNotice}
                  onPreviewMap={onPreviewMap}
                  onBackToMenu={() => selectHubTab('singleplayer')}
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
                  deviceCategory="MOBILE"
                  onJoinOnlineServer={onJoinOnlineServer}
                  onOpenAccount={() => selectHubTab('account')}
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
                  onOpenAccount={() => selectHubTab('account')}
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
                  deviceCategory="MOBILE"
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

          {/* Thumb-reachable Bottom Sheet for Secondary Sections (Portrait) */}
          {!isLandscape && moreOpen && (
            <div className="fixed inset-x-0 bottom-14 z-30 bg-[#121722] border-t border-white/15 p-3 shadow-2xl space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300 px-1">
                <span>More Operations</span>
                <button type="button" onClick={() => setMoreOpen(false)} className="text-slate-400 p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {secondaryTabs.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectHubTab(id)}
                    className={`p-3 min-h-[44px] rounded-xl border text-left text-xs font-semibold flex items-center gap-2 ${
                      hubTab === id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[#0B0E14] text-slate-200 border-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Thumb-reachable Bottom Tab Bar (Portrait only) */}
          {!isLandscape && (
            <nav className="h-14 safe-pb shrink-0 border-t border-white/10 bg-[#0B0E14] px-1 grid grid-cols-6 items-center">
              {primaryTabs.map(({ id, label, Icon, badge }) => {
                const active = hubTab === id && !moreOpen;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectHubTab(id)}
                    className={`relative min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold ${
                      active ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 mb-0.5" />
                    <span>{label}</span>
                    {badge !== undefined && (
                      <span className="absolute top-0.5 right-2 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-bold">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className={`min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold ${
                  moreOpen || secondaryTabs.some((t) => t.id === hubTab)
                    ? 'text-amber-400'
                    : 'text-slate-400'
                }`}
              >
                <Menu className="w-4 h-4 mb-0.5" />
                <span>More</span>
              </button>
            </nav>
          )}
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
            deviceCategory="MOBILE"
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
            <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/90 p-3 overflow-y-auto tactical-scroll">
              <div className="w-full max-w-2xl space-y-2.5 my-auto">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-base text-white">
                    LEFPS · Mobile Settings
                  </h3>
                  <button
                    type="button"
                    onClick={onCloseInMatchSettings}
                    className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs"
                  >
                    Back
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
