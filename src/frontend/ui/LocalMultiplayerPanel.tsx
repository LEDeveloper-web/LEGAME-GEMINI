import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Gamepad2,
  Lock,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Server,
  Shield,
  Smartphone,
  Unlock,
  UserX,
  Wifi,
} from 'lucide-react';
import {
  DEFAULT_LAN_PORT,
  parseLocalAddressInput,
} from '../../shared/lanAddress.ts';
import { MAPS, getMapById } from '../../shared/maps.ts';
import { GAME_MODES, getModeById } from '../../shared/modes.ts';
import type {
  AccountProfile,
  BotDifficulty,
  DeviceCategory,
  DiscoveredLanServer,
  GameModeId,
  LanInterfaceInfo,
  LanNetworkInterfaceType,
  LanRoomInfo,
  MapId,
} from '../../shared/types.ts';
import { loadOfflineStats, saveOfflineStats } from '../accounts/sessionStore.ts';
import type { LanHostConfigInput } from '../network/lanSessionTypes.ts';
import { getNativeAndroidHost } from '../network/lanClient.ts';

type LocalSubView = 'menu' | 'create' | 'join' | 'find' | 'lobby';

interface NetworkInfoPayload {
  primaryIp: string | null;
  networkType: LanNetworkInterfaceType;
  interfaces: LanInterfaceInfo[];
  defaultPort: number;
  discoveryPort: number;
  isCloudHosted: boolean;
  activeHost: LanRoomInfo | null;
}

interface LocalMultiplayerPanelProps {
  account: AccountProfile | null;
  deviceCategory: DeviceCategory;
  lanRoom: LanRoomInfo | null;
  lanIsHost: boolean;
  lanPingMs: number;
  lanConnecting: boolean;
  lanError: string | null;
  lanHostDisconnectedNotice: string | null;
  onDismissNotice: () => void;
  onPreviewMap: (mapId: MapId) => void;
  onBackToMenu: () => void;
  onStartHosting: (config: LanHostConfigInput) => Promise<boolean>;
  onConnectToIp: (params: {
    ip: string;
    port: number;
    passcode?: string;
    nickname: string;
  }) => Promise<boolean>;
  onHostStartMatch: () => void;
  onHostUpdateSettings: (patch: {
    mapId?: MapId;
    mode?: GameModeId;
    maxPlayers?: number;
    locked?: boolean;
    passcode?: string;
  }) => void;
  onHostKickPlayer: (playerId: string) => void;
  onLeaveOrEndLan: () => void;
}

export const LocalMultiplayerPanel: React.FC<LocalMultiplayerPanelProps> = ({
  account,
  deviceCategory,
  lanRoom,
  lanIsHost,
  lanPingMs,
  lanConnecting,
  lanError,
  lanHostDisconnectedNotice,
  onDismissNotice,
  onPreviewMap,
  onBackToMenu,
  onStartHosting,
  onConnectToIp,
  onHostStartMatch,
  onHostUpdateSettings,
  onHostKickPlayer,
  onLeaveOrEndLan,
}) => {
  const [view, setView] = useState<LocalSubView>(lanRoom ? 'lobby' : 'menu');
  const [netInfo, setNetInfo] = useState<NetworkInfoPayload | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Create Server State
  const [srvName, setSrvName] = useState('LEFPS Local Match');
  const [hostNickname, setHostNickname] = useState(
    () => account?.displayName || loadOfflineStats().guestName
  );
  const [srvMaxPlayers, setSrvMaxPlayers] = useState(10);
  const [srvMap, setSrvMap] = useState<MapId>('desert_base');
  const [srvMode, setSrvMode] = useState<GameModeId>('tdm');
  const [srvDuration, setSrvDuration] = useState(300);
  const [srvVisibility, setSrvVisibility] = useState<'public' | 'private'>('public');
  const [srvPasscode, setSrvPasscode] = useState('');
  const [srvAllowBots, setSrvAllowBots] = useState(true);
  const [srvBotCount, setSrvBotCount] = useState(2);
  const [srvBotDiff, setSrvBotDiff] = useState<BotDifficulty>('Medium');
  const [srvPort, setSrvPort] = useState(String(DEFAULT_LAN_PORT));
  const [createError, setCreateError] = useState<string | null>(null);

  // Join by IP State (IP-Only Join System: supports "192.168.43.1" OR "192.168.43.1:7777")
  const [joinIpInput, setJoinIpInput] = useState('');
  const [joinPortInput, setJoinPortInput] = useState(String(DEFAULT_LAN_PORT));
  const [joinPasscode, setJoinPasscode] = useState('');
  const [joinNickname, setJoinNickname] = useState(
    () => account?.displayName || loadOfflineStats().guestName
  );
  const [joinValidationError, setJoinValidationError] = useState<string | null>(null);

  // Find Local Servers State
  const [scanning, setScanning] = useState(false);
  const [discoveredServers, setDiscoveredServers] = useState<DiscoveredLanServer[]>([]);
  const [selectedDiscovered, setSelectedDiscovered] = useState<DiscoveredLanServer | null>(null);
  const [discoveredPasscode, setDiscoveredPasscode] = useState('');

  // Host Control Panel Passcode Editor
  const [newPasscodeDraft, setNewPasscodeDraft] = useState('');

  const nativeAndroid = getNativeAndroidHost();

  const refreshNetworkInfo = useCallback(async () => {
    if (nativeAndroid) {
      try {
        const parsed = JSON.parse(nativeAndroid.getNetworkInfo());
        setNetInfo({
          primaryIp: parsed.primaryIp || null,
          networkType: parsed.networkType || 'hotspot',
          interfaces: (parsed.allIps || []).map((ip: string, idx: number) => ({
            name: idx === 0 ? parsed.networkType || 'wlan0' : `net${idx}`,
            address: ip,
            netmask: '255.255.255.0',
            networkType: parsed.networkType || 'wifi',
            priority: 100 - idx,
          })),
          defaultPort: DEFAULT_LAN_PORT,
          discoveryPort: DEFAULT_LAN_PORT + 1,
          isCloudHosted: false,
          activeHost: parsed.room || null,
        });
        return;
      } catch {
        // fallback to local backend query
      }
    }

    try {
      const res = await fetch('/device_server/api/local-lan/network-info');
      if (res.ok) {
        const data: NetworkInfoPayload = await res.json();
        setNetInfo(data);
      }
    } catch {
      // ignore if unreachable
    }
  }, [nativeAndroid]);

  useEffect(() => {
    void refreshNetworkInfo();
  }, [refreshNetworkInfo]);

  useEffect(() => {
    if (lanRoom) {
      setView('lobby');
    } else if (view === 'lobby') {
      setView('menu');
    }
  }, [lanRoom, view]);

  const handleIpFieldChange = (val: string) => {
    setJoinIpInput(val);
    setJoinValidationError(null);
    const colonIdx = val.indexOf(':');
    if (colonIdx !== -1) {
      const maybePort = val.slice(colonIdx + 1).trim();
      if (/^\d{1,5}$/.test(maybePort)) {
        setJoinPortInput(maybePort);
      }
    }
  };

  const parsedJoinPreview = joinIpInput.trim()
    ? parseLocalAddressInput(joinIpInput, joinPortInput)
    : null;

  const handleStartHostingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    onDismissNotice();

    const cleanNick = hostNickname.trim().slice(0, 24) || 'LocalHost';
    const portNum = Number(srvPort.trim() || DEFAULT_LAN_PORT);
    if (!Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) {
      setCreateError('Port must be between 1024 and 65535 (default 7777).');
      return;
    }
    if (srvVisibility === 'private' && !srvPasscode.trim()) {
      setCreateError('Enter a passcode for a private local room.');
      return;
    }

    if (!account) {
      const st = loadOfflineStats();
      saveOfflineStats({ ...st, guestName: cleanNick });
    }

    const ok = await onStartHosting({
      serverName: srvName.trim() || 'LEFPS Local Match',
      hostNickname: cleanNick,
      port: portNum,
      maxPlayers: srvMaxPlayers,
      mapId: srvMap,
      mode: srvMode,
      matchDurationSec: srvDuration,
      visibility: srvVisibility,
      passcode: srvVisibility === 'private' ? srvPasscode.trim() : '',
      allowBots: srvAllowBots,
      botCount: srvAllowBots ? srvBotCount : 0,
      botDifficulty: srvBotDiff,
    });

    if (ok) {
      setView('lobby');
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinValidationError(null);
    onDismissNotice();

    const parsed = parseLocalAddressInput(joinIpInput, joinPortInput);
    if (!parsed.ok) {
      setJoinValidationError(parsed.error);
      return;
    }

    const cleanNick = joinNickname.trim().slice(0, 24) || 'LEFPS-Guest';
    if (!account) {
      const st = loadOfflineStats();
      saveOfflineStats({ ...st, guestName: cleanNick });
    }

    await onConnectToIp({
      ip: parsed.ip,
      port: parsed.port,
      passcode: joinPasscode.trim() || undefined,
      nickname: cleanNick,
    });
  };

  const handleScanLocalServers = useCallback(async () => {
    setScanning(true);
    setDiscoveredServers([]);
    onDismissNotice();
    try {
      const res = await fetch('/device_server/api/local-lan/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port: Number(joinPortInput) || DEFAULT_LAN_PORT }),
      });
      if (res.ok) {
        const data = await res.json();
        setDiscoveredServers(data.servers || []);
      }
    } catch {
      setDiscoveredServers([]);
    } finally {
      setScanning(false);
    }
  }, [joinPortInput, onDismissNotice]);

  const copyAddress = async (addr: string) => {
    try {
      await navigator.clipboard?.writeText(addr);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const supportedLanModes = GAME_MODES.filter((m) =>
    ['tdm', 'dm', 'ctf', 'bomb', 'arms_race'].includes(m.id)
  );

  return (
    <div className="space-y-4">
      {/* Host Disconnection or Connection Error Banner */}
      {lanHostDisconnectedNotice && (
        <div className="rounded-xl bg-red-950/90 border border-red-500/60 p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-display font-bold text-sm text-red-200">
                {lanHostDisconnectedNotice}
              </div>
              <p className="text-xs text-red-300 mt-0.5">
                The host ended the local server or disconnected from the LAN. Connect to another local host or create a new room.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissNotice}
            className="px-3 py-1 rounded bg-red-900/70 text-xs text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {(lanError || createError || joinValidationError) && (
        <div className="rounded-xl bg-red-950/80 border border-red-500/50 p-3.5 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{lanError || createError || joinValidationError}</span>
        </div>
      )}

      {/* VIEW 1: LOCAL MULTIPLAYER MAIN MENU */}
      {view === 'menu' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display font-bold text-xl text-white flex items-center gap-2">
                  <Wifi className="w-5 h-5 text-emerald-400" />
                  <span>LEFPS · Local Multiplayer (Hotspot &amp; Wi-Fi LAN)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Play directly over your local Wi-Fi router or Mobile Hotspot with zero internet or cloud server required.
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/10 text-xs font-mono-num">
                {netInfo?.primaryIp ? (
                  <span className="text-emerald-400">
                    {netInfo.networkType.toUpperCase()} IP: {netInfo.primaryIp}:{netInfo.defaultPort}
                  </span>
                ) : (
                  <span className="text-amber-300">LAN Port: {DEFAULT_LAN_PORT}</span>
                )}
              </div>
            </div>

            {/* Required 4 Main Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => {
                  onDismissNotice();
                  setView('create');
                }}
                className="p-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-left transition-colors shadow-lg"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <Plus className="w-5 h-5" />
                  <span className="text-[10px] font-mono-num font-bold uppercase px-1.5 py-0.5 rounded bg-black/15">
                    PORT {DEFAULT_LAN_PORT}
                  </span>
                </div>
                <div className="font-display font-bold text-sm">CREATE LOCAL SERVER</div>
                <div className="text-[11px] text-slate-900 mt-0.5">
                  Host match &amp; display your LAN IP
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onDismissNotice();
                  setView('join');
                }}
                className="p-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-left transition-colors shadow-lg"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <Server className="w-5 h-5" />
                  <span className="text-[10px] font-mono-num font-bold uppercase px-1.5 py-0.5 rounded bg-black/15">
                    IP / IP:PORT
                  </span>
                </div>
                <div className="font-display font-bold text-sm">JOIN LOCAL SERVER</div>
                <div className="text-[11px] text-slate-900 mt-0.5">
                  Connect directly by local IP
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onDismissNotice();
                  setView('find');
                  void handleScanLocalServers();
                }}
                className="p-4 rounded-xl bg-[#0B0E14] hover:bg-slate-900 border border-white/15 text-white text-left transition-colors"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <Radio className="w-5 h-5 text-sky-400" />
                  <span className="text-[10px] font-mono-num text-sky-300">UDP SCAN</span>
                </div>
                <div className="font-display font-bold text-sm">FIND LOCAL SERVERS</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Scan Wi-Fi / Hotspot LAN
                </div>
              </button>

              <button
                type="button"
                onClick={onBackToMenu}
                className="p-4 rounded-xl bg-[#0B0E14] hover:bg-slate-900 border border-white/15 text-slate-200 text-left transition-colors"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <ArrowLeft className="w-5 h-5 text-slate-400" />
                </div>
                <div className="font-display font-bold text-sm">BACK</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Return to main modes
                </div>
              </button>
            </div>
          </div>

          {/* Honest Browser Capabilities + Android Hotspot Instructions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#121722] border border-white/10 p-4 space-y-2">
              <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                <span>Android Mobile Hotspot &amp; Wi-Fi Setup</span>
              </div>
              <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside">
                <li>
                  On the Host phone, open <strong>Android Settings &rarr; Network &amp; Internet &rarr; Hotspot &amp; tethering &rarr; Wi-Fi hotspot</strong> and turn it ON manually (browsers cannot toggle Android hotspot hardware).
                </li>
                <li>
                  All joining players connect their devices to that Hotspot or the same Wi-Fi router.
                </li>
                <li>
                  Host starts hosting in the {nativeAndroid ? 'Android Native Host App (Active)' : 'LEFPS Local Host runtime / Android Host wrapper'} and shares its Local IP (e.g. <span className="font-mono-num text-amber-300">192.168.43.1</span>) and Port (<span className="font-mono-num text-amber-300">7777</span>).
                </li>
              </ol>
            </div>

            <div className="rounded-xl bg-[#121722] border border-white/10 p-4 space-y-2">
              <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
                <Shield className="w-4 h-4" />
                <span>Local Runtime &amp; Browser Limitations</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {nativeAndroid
                  ? 'Android Native LAN Host bridge detected: foreground LAN WebSocket (7777) and UDP discovery (7778) run natively on this device.'
                  : netInfo?.isCloudHosted
                  ? 'You are currently viewing LEFPS over an internet/cloud browser session. A standard web browser sandbox cannot open raw Android hotspot hardware or bind port 7777 after closing. For true offline LAN hosting on PC/Laptop run `npm run lan-host` locally, or use the LEFPS Android Native Host app on Android.'
                  : `Local server runtime active on this device (${netInfo?.interfaces?.map((i) => `${i.address} (${i.networkType})`).join(', ') || 'detecting'}). Port ${DEFAULT_LAN_PORT} listens directly on your LAN interfaces.`}
              </p>
              {deviceCategory === 'MOBILE' && !nativeAndroid && (
                <p className="text-[11px] text-amber-300">
                  Mobile Browser Notice: Join any PC/Android LAN host using <strong>JOIN LOCAL SERVER</strong>, or install the LEFPS Android Host component to host matches directly from Android Hotspot.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: CREATE LOCAL SERVER */}
      {view === 'create' && (
        <form
          onSubmit={handleStartHostingSubmit}
          className="rounded-xl bg-[#121722] border border-amber-500/40 p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h3 className="font-display font-bold text-lg text-white">CREATE LOCAL SERVER</h3>
              <p className="text-xs text-slate-400">
                Starts an authoritative local LAN game server on your Wi-Fi / Hotspot interface.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-[#0B0E14] border border-white/15 text-xs font-mono-num text-amber-300">
              {netInfo?.primaryIp ? `${netInfo.primaryIp}:${srvPort || DEFAULT_LAN_PORT}` : `Port ${srvPort}`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Server Name</label>
              <input
                type="text"
                required
                maxLength={36}
                value={srvName}
                onChange={(e) => setSrvName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Player Nickname</label>
              <input
                type="text"
                required
                maxLength={24}
                value={hostNickname}
                onChange={(e) => setHostNickname(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Maximum Players (2-16)</label>
              <input
                type="number"
                min={2}
                max={16}
                value={srvMaxPlayers}
                onChange={(e) => setSrvMaxPlayers(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Map</label>
              <select
                value={srvMap}
                onChange={(e) => {
                  const id = e.target.value as MapId;
                  setSrvMap(id);
                  onPreviewMap(id);
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                {MAPS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.theme})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Game Mode</label>
              <select
                value={srvMode}
                onChange={(e) => setSrvMode(e.target.value as GameModeId)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                {supportedLanModes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Match Duration (seconds)</label>
              <input
                type="number"
                min={60}
                max={1200}
                step={30}
                value={srvDuration}
                onChange={(e) => setSrvDuration(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Local Room Type</label>
              <select
                value={srvVisibility}
                onChange={(e) => setSrvVisibility(e.target.value as 'public' | 'private')}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                <option value="public">Public Local Room</option>
                <option value="private">Private Local Room (Passcode)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Optional Passcode {srvVisibility === 'private' ? '(Required)' : ''}
              </label>
              <input
                type="password"
                value={srvPasscode}
                onChange={(e) => {
                  setSrvPasscode(e.target.value);
                  if (e.target.value.trim()) setSrvVisibility('private');
                }}
                placeholder="Leave blank for open room"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Local Port (Default 7777)</label>
              <input
                type="number"
                min={1024}
                max={65535}
                value={srvPort}
                onChange={(e) => setSrvPort(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
              />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0E14] border border-white/10">
              <label className="flex items-center gap-2 text-xs text-white font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={srvAllowBots}
                  onChange={(e) => setSrvAllowBots(e.target.checked)}
                  className="accent-amber-500 w-4 h-4"
                />
                <span>Allow AI Bots</span>
              </label>
              {srvAllowBots && (
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={srvBotCount}
                  onChange={(e) => setSrvBotCount(Number(e.target.value))}
                  aria-label="Bot Count"
                  className="w-16 px-2 py-1 rounded bg-slate-900 border border-white/15 text-xs text-white font-mono-num"
                />
              )}
            </div>

            {srvAllowBots && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Bot Difficulty</label>
                <select
                  value={srvBotDiff}
                  onChange={(e) => setSrvBotDiff(e.target.value as BotDifficulty)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
                >
                  {(['Easy', 'Medium', 'Hard', 'Veteran'] as const).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setView('menu')}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={lanConnecting}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{lanConnecting ? 'STARTING...' : 'START HOSTING'}</span>
            </button>
          </div>
        </form>
      )}

      {/* VIEW 3: JOIN LOCAL SERVER (STRICT IP / IP:PORT ONLY) */}
      {view === 'join' && (
        <form
          onSubmit={handleConnectSubmit}
          className="rounded-xl bg-[#121722] border border-emerald-500/40 p-5 space-y-4 max-w-2xl"
        >
          <div className="border-b border-white/10 pb-3">
            <h3 className="font-display font-bold text-lg text-white">JOIN LOCAL SERVER BY IP</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Connect directly to a host on your Hotspot or Wi-Fi using only <strong className="text-white">IP</strong> (defaults to <span className="font-mono-num text-emerald-400">7777</span>) or <strong className="text-white">IP:Port</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Host IP Address (IP or IP:Port)
              </label>
              <input
                type="text"
                required
                value={joinIpInput}
                onChange={(e) => handleIpFieldChange(e.target.value)}
                placeholder="192.168.43.1 or 192.168.43.1:7777"
                className="w-full px-3 py-2.5 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Port (Default: 7777)</label>
              <input
                type="text"
                value={joinPortInput}
                onChange={(e) => {
                  setJoinPortInput(e.target.value);
                  setJoinValidationError(null);
                }}
                placeholder="7777"
                className="w-full px-3 py-2.5 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Optional Passcode</label>
              <input
                type="password"
                value={joinPasscode}
                onChange={(e) => setJoinPasscode(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Player Nickname (Offline Ready)</label>
              <input
                type="text"
                required
                maxLength={24}
                value={joinNickname}
                onChange={(e) => setJoinNickname(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              />
            </div>
          </div>

          {parsedJoinPreview && (
            <div
              className={`px-3 py-2 rounded-lg text-xs font-mono-num border ${
                parsedJoinPreview.ok
                  ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-950/40 border-amber-500/30 text-amber-300'
              }`}
            >
              {parsedJoinPreview.ok
                ? `Target Address: ${parsedJoinPreview.address}`
                : parsedJoinPreview.error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setView('menu')}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={lanConnecting}
              className="px-6 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs"
            >
              {lanConnecting ? 'CONNECTING...' : 'CONNECT'}
            </button>
          </div>
        </form>
      )}

      {/* VIEW 4: FIND LOCAL SERVERS (REAL UDP BROADCAST DISCOVERY) */}
      {view === 'find' && (
        <div className="rounded-xl bg-[#121722] border border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h3 className="font-display font-bold text-lg text-white">FIND LOCAL SERVERS</h3>
              <p className="text-xs text-slate-400">
                Showing only LEFPS local servers that responded to live LAN UDP discovery.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleScanLocalServers}
                disabled={scanning}
                className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
                <span>{scanning ? 'Scanning LAN...' : 'Scan Again'}</span>
              </button>
              <button
                type="button"
                onClick={() => setView('menu')}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs text-white"
              >
                BACK
              </button>
            </div>
          </div>

          {discoveredServers.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Radio className="w-8 h-8 text-slate-500 mx-auto" />
              <div className="text-sm font-semibold text-slate-200">
                {scanning ? 'Searching local Wi-Fi / Hotspot network...' : 'No active local servers responded to LAN broadcast.'}
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Some routers, hotspots, and remote browsers isolate UDP multicast/broadcast packets. Use <strong>JOIN LOCAL SERVER</strong> to connect directly with the host&apos;s IP or IP:Port.
              </p>
              <button
                type="button"
                onClick={() => setView('join')}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs"
              >
                Join by Host IP Address
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {discoveredServers.map((srv) => (
                <div
                  key={`${srv.serverId}_${srv.address}`}
                  className="p-3.5 rounded-xl bg-[#0B0E14] border border-white/10 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      {srv.hasPasscode && <Lock className="w-3.5 h-3.5 text-amber-400" />}
                      <span>{srv.serverName}</span>
                      <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                        {srv.networkType.toUpperCase()}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300">
                      Host: <strong>{srv.hostNickname}</strong> · {getMapById(srv.mapId).name} ·{' '}
                      <span className="text-amber-300">{getModeById(srv.mode).name}</span>
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      Address: {srv.address} · Players: {srv.playerCount}/{srv.maxPlayers} · Ping: {srv.pingMs} ms
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (srv.hasPasscode) {
                        setSelectedDiscovered(srv);
                        setDiscoveredPasscode('');
                      } else {
                        void onConnectToIp({
                          ip: srv.localIp,
                          port: srv.port,
                          nickname: joinNickname.trim() || 'LEFPS-Guest',
                        });
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    Connect
                  </button>
                </div>
              ))}
            </div>
          )}

          {selectedDiscovered && (
            <div className="p-4 rounded-xl bg-[#0B0E14] border border-amber-500/40 space-y-3">
              <div className="text-xs font-semibold text-white">
                Enter Passcode for {selectedDiscovered.serverName} ({selectedDiscovered.address})
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={discoveredPasscode}
                  onChange={(e) => setDiscoveredPasscode(e.target.value)}
                  placeholder="Room passcode"
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    void onConnectToIp({
                      ip: selectedDiscovered.localIp,
                      port: selectedDiscovered.port,
                      passcode: discoveredPasscode,
                      nickname: joinNickname.trim() || 'LEFPS-Guest',
                    });
                    setSelectedDiscovered(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                >
                  Join
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDiscovered(null)}
                  className="px-3 py-2 rounded-lg bg-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: LOCAL HOST CONTROL PANEL & CLIENT LOBBY */}
      {view === 'lobby' && lanRoom && (
        <div className="space-y-4">
          {/* Server Information Header */}
          <div className="rounded-xl bg-[#121722] border border-emerald-500/40 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-[11px] font-bold tracking-widest text-emerald-400 uppercase">
                  LEFPS LOCAL SERVER · {lanIsHost ? 'HOSTING' : 'CONNECTED'}
                </div>
                <h3 className="font-display font-bold text-2xl text-white mt-0.5">
                  {lanRoom.serverName}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyAddress(lanRoom.address)}
                  className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-amber-500/40 text-xs font-mono-num text-amber-300 flex items-center gap-1.5"
                >
                  {copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Address: {lanRoom.address}</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveOrEndLan}
                  className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs"
                >
                  {lanIsHost ? 'END SERVER' : 'Leave Lobby'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10">
                <div className="text-[10px] text-slate-400">HOST PLAYER</div>
                <div className="font-semibold text-white mt-0.5">{lanRoom.hostNickname}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10">
                <div className="text-[10px] text-slate-400">LOCAL IP &amp; PORT</div>
                <div className="font-mono-num text-amber-300 mt-0.5">{lanRoom.address}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10">
                <div className="text-[10px] text-slate-400">NETWORK / STATUS</div>
                <div className="font-mono-num text-emerald-400 mt-0.5">
                  {lanRoom.networkType.toUpperCase()} · {lanIsHost ? 'HOSTING' : `CONNECTED (${lanPingMs} ms)`}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10">
                <div className="text-[10px] text-slate-400">PLAYERS / ROOM</div>
                <div className="font-mono-num text-white mt-0.5">
                  {lanRoom.playerCount} / {lanRoom.maxPlayers} · {lanRoom.locked ? 'LOCKED' : lanRoom.visibility.toUpperCase()}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10 col-span-2">
                <div className="text-[10px] text-slate-400">SELECTED MAP &amp; MODE</div>
                <div className="font-semibold text-white mt-0.5">
                  {getMapById(lanRoom.mapId).name} — <span className="text-amber-300">{getModeById(lanRoom.mode).name}</span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10 col-span-2">
                <div className="text-[10px] text-slate-400">DETECTED LAN INTERFACES</div>
                <div className="font-mono-num text-slate-300 mt-0.5 truncate">
                  {lanRoom.allLocalIps.map((ip) => `${ip}:${lanRoom.port}`).join(' · ')}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Connected Players List */}
            <div className="lg:col-span-6 rounded-xl bg-[#121722] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Gamepad2 className="w-4 h-4 text-amber-400" />
                  <span>Connected Lobby Players ({lanRoom.playerCount}/{lanRoom.maxPlayers})</span>
                </div>
                {lanRoom.allowBots && (
                  <span className="text-[11px] font-mono-num text-slate-400">
                    +{lanRoom.botCount} AI Bots ({lanRoom.botDifficulty})
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {lanRoom.players.map((p) => (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/10 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          p.team === 'alpha'
                            ? 'bg-sky-500/20 text-sky-300'
                            : p.team === 'bravo'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {p.team.toUpperCase()}
                      </span>
                      <span className="font-semibold text-white truncate">{p.nickname}</span>
                      {p.isHost && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold">
                          HOST
                        </span>
                      )}
                      {p.leid && <span className="text-[10px] font-mono-num text-slate-500">{p.leid}</span>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num text-[11px] text-emerald-400">
                        {p.isHost ? 'LOCAL' : `${p.pingMs} ms`}
                      </span>
                      {lanIsHost && !p.isHost && (
                        <button
                          type="button"
                          onClick={() => onHostKickPlayer(p.id)}
                          title="Kick Player"
                          className="p-1.5 rounded bg-red-950/70 hover:bg-red-900 text-red-300"
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Host Control Panel OR Client Wait Card */}
            <div className="lg:col-span-6 rounded-xl bg-[#121722] border border-white/10 p-4 space-y-3">
              {lanIsHost ? (
                <>
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-amber-400">HOST CONTROL PANEL</div>
                    <button
                      type="button"
                      onClick={() => onHostUpdateSettings({ locked: !lanRoom.locked })}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 ${
                        lanRoom.locked
                          ? 'bg-red-950 text-red-300 border border-red-500/40'
                          : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      {lanRoom.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      <span>{lanRoom.locked ? 'Unlock Room' : 'Lock Room'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Change Map</label>
                      <select
                        value={lanRoom.mapId}
                        onChange={(e) => {
                          const id = e.target.value as MapId;
                          onPreviewMap(id);
                          onHostUpdateSettings({ mapId: id });
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
                      >
                        {MAPS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Change Game Mode</label>
                      <select
                        value={lanRoom.mode}
                        onChange={(e) => onHostUpdateSettings({ mode: e.target.value as GameModeId })}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
                      >
                        {supportedLanModes.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Player Capacity (2-16)</label>
                      <input
                        type="number"
                        min={Math.max(2, lanRoom.playerCount)}
                        max={16}
                        value={lanRoom.maxPlayers}
                        onChange={(e) =>
                          onHostUpdateSettings({ maxPlayers: Number(e.target.value) })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Change Passcode</label>
                      <div className="flex gap-1.5">
                        <input
                          type="password"
                          value={newPasscodeDraft}
                          onChange={(e) => setNewPasscodeDraft(e.target.value)}
                          placeholder={lanRoom.hasPasscode ? 'New passcode (blank=public)' : 'Set passcode'}
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onHostUpdateSettings({ passcode: newPasscodeDraft });
                            setNewPasscodeDraft('');
                          }}
                          className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-white font-semibold"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onHostStartMatch}
                    className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>START MATCH ({lanRoom.playerCount} Players Ready)</span>
                  </button>
                </>
              ) : (
                <div className="h-full flex flex-col justify-center items-center text-center py-6 space-y-3">
                  <Wifi className="w-8 h-8 text-emerald-400 animate-pulse" />
                  <div className="font-display font-bold text-base text-white">
                    Connected to {lanRoom.hostNickname}&apos;s Local Server
                  </div>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Waiting for host to start the match. Map ({getMapById(lanRoom.mapId).name}) and Mode ({getModeById(lanRoom.mode).name}) synchronize automatically.
                  </p>
                  <div className="px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-emerald-500/30 text-xs font-mono-num text-emerald-300">
                    HOST IP: {lanRoom.localIp} · PING: {lanPingMs} ms · STATUS: CONNECTED
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
