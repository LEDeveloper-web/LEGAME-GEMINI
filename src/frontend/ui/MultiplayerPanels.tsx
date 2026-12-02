import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Plus, RefreshCw, Search, Wifi, Globe, Server } from 'lucide-react';
import { MAPS, getMapById } from '../../shared/maps.ts';
import { GAME_MODES, getModeById } from '../../shared/modes.ts';
import { REGIONS, recommendRegionFromTimezone } from '../../shared/regions.ts';
import type {
  AccountProfile,
  BotDifficulty,
  DeviceCategory,
  GameModeId,
  MapId,
  MultiplayerServerInfo,
  RegionId,
} from '../../shared/types.ts';
import { authHeaders } from '../accounts/sessionStore.ts';
import { syncServerMetadataToFirestore } from '../lib/firebaseSync.ts';

interface MultiplayerPanelsProps {
  mode: 'online' | 'local';
  account: AccountProfile | null;
  preferredRegion: RegionId;
  deviceCategory: DeviceCategory;
  onJoinOnlineServer: (server: MultiplayerServerInfo, passcode?: string, customWsUrl?: string) => void;
  onOpenAccount: () => void;
  onPreviewMap: (mapId: MapId) => void;
}

export const MultiplayerPanels: React.FC<MultiplayerPanelsProps> = ({
  mode,
  account,
  preferredRegion,
  deviceCategory,
  onJoinOnlineServer,
  onOpenAccount,
  onPreviewMap,
}) => {
  const [servers, setServers] = useState<MultiplayerServerInfo[]>([]);
  const [regionFilter, setRegionFilter] = useState<string>(preferredRegion || 'All');
  const [search, setSearch] = useState('');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Server Form
  const [showCreate, setShowCreate] = useState(false);
  const [srvName, setSrvName] = useState('LEFPS Tactical Room');
  const [srvRegion, setSrvRegion] = useState<RegionId>(preferredRegion);
  const [srvMaxPlayers, setSrvMaxPlayers] = useState(10);
  const [srvVisibility, setSrvVisibility] = useState<'public' | 'private'>('public');
  const [srvPasscode, setSrvPasscode] = useState('');
  const [srvAllowInviteBypass, setSrvAllowInviteBypass] = useState(false);
  const [srvMap, setSrvMap] = useState<MapId>('desert_base');
  const [srvMode, setSrvMode] = useState<GameModeId>('tdm');
  const [srvDuration, setSrvDuration] = useState(300);
  const [srvBots, setSrvBots] = useState(mode === 'local' ? 2 : 0);
  const [srvBotDiff, setSrvBotDiff] = useState<BotDifficulty>('Medium');
  const [srvRestriction, setSrvRestriction] = useState<MultiplayerServerInfo['weaponRestriction']>('all');

  // Private Passcode Prompt
  const [passcodeTarget, setPasscodeTarget] = useState<MultiplayerServerInfo | null>(null);
  const [joinPasscode, setJoinPasscode] = useState('');

  // Local LAN Info & Direct IP Join
  const [lanInfo, setLanInfo] = useState<{ ips: string[]; port: number } | null>(null);
  const [directIp, setDirectIp] = useState('');
  const [directPort, setDirectPort] = useState('3000');
  const [directServerId, setDirectServerId] = useState('');
  const [directPasscode, setDirectPasscode] = useState('');
  const [directServersFound, setDirectServersFound] = useState<MultiplayerServerInfo[]>([]);

  const measurePing = useCallback(async () => {
    const start = performance.now();
    try {
      const res = await fetch('/device_server/api/servers/regions/ping');
      if (res.ok) {
        setPingMs(Math.max(1, Math.round(performance.now() - start)));
      }
    } catch {
      setPingMs(null);
    }
  }, []);

  const fetchServers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        local: mode === 'local' ? 'true' : 'false',
        region: mode === 'online' ? regionFilter : 'All',
        search,
      });
      const res = await fetch(`/device_server/api/servers?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();
      setServers(data.servers || []);
    } catch {
      setError('Unable to reach LEFPS Central Device Server.');
    } finally {
      setLoading(false);
    }
  }, [mode, regionFilter, search]);

  useEffect(() => {
    void fetchServers();
    void measurePing();
    if (mode === 'local') {
      fetch('/device_server/api/local/network-info', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) {
            setLanInfo(d);
            if (!directIp && d.ips?.[0]) setDirectIp(d.ips[0]);
            if (d.port) setDirectPort(String(d.port));
          }
        })
        .catch(() => {});
    }
  }, [fetchServers, measurePing, mode, directIp]);

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const endpoint =
      mode === 'local' ? '/device_server/api/local/servers' : '/device_server/api/servers';
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        name: srvName,
        region: srvRegion,
        maxPlayers: srvMaxPlayers,
        visibility: srvVisibility,
        passcode: srvPasscode,
        allowInviteBypass: srvAllowInviteBypass,
        mapId: srvMap,
        mode: srvMode,
        matchDurationSec: srvDuration,
        botCount: srvBots,
        botDifficulty: srvBotDiff,
        weaponRestriction: srvRestriction,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to create server');
      return;
    }
    setShowCreate(false);
    void syncServerMetadataToFirestore(data.server).catch(() => {});
    void fetchServers();
    onJoinOnlineServer(data.server, srvVisibility === 'private' ? srvPasscode : undefined);
  };

  const handleSearchDirectLanIp = async () => {
    setError(null);
    const ip = directIp.trim();
    const port = directPort.trim() || '3000';
    if (!ip) {
      setError('Enter the host local IPv4 address.');
      return;
    }
    try {
      const proto = window.location.protocol === 'https:' ? 'https' : 'http';
      const res = await fetch(`${proto}://${ip}:${port}/device_server/api/local/servers`);
      const data = await res.json();
      setDirectServersFound(data.servers || []);
      if ((data.servers || []).length === 0) {
        setError(`Connected to ${ip}:${port}, but no active local rooms were found there yet.`);
      }
    } catch {
      setError(
        `Could not query http://${ip}:${port}. Ensure both devices are on the same Wi-Fi/Hotspot and port ${port} is reachable.`
      );
    }
  };

  if (mode === 'online' && !account) {
    return (
      <div className="rounded-xl bg-[#121722] border border-white/10 p-8 text-center max-w-lg mx-auto">
        <Globe className="w-10 h-10 text-amber-400 mx-auto mb-3" />
        <h2 className="font-display font-bold text-xl text-white mb-2">LEID Authentication Required</h2>
        <p className="text-sm text-slate-400 mb-4">
          Online multiplayer servers, regional matchmaking, and validated career stats require an active LEID account. Offline Singleplayer and Local LAN work without login.
        </p>
        <button
          type="button"
          onClick={onOpenAccount}
          className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm"
        >
          Sign In / Create LEID
        </button>
      </div>
    );
  }

  const recommended = recommendRegionFromTimezone();

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="rounded-xl bg-[#121722] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'online' ? (
            <>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                <option value="All">All Continents (Global)</option>
                {REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} ({r.hubCity})
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-slate-400">
                Recommended: <strong className="text-amber-400">{recommended}</strong>
                {pingMs !== null && <span className="font-mono-num ml-2">· {pingMs} ms</span>}
              </span>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Wifi className="w-4 h-4 text-emerald-400" />
              <span>
                Local Wi-Fi / Hotspot LAN Host:{' '}
                <strong className="font-mono-num text-amber-400">
                  {lanInfo ? `${lanInfo.ips.join(' / ')}:${lanInfo.port}` : 'Detecting...'}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search servers..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => fetchServers()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            <span>{mode === 'local' ? 'Create Local Server' : 'Create Server'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-lg bg-red-950/70 border border-red-500/40 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Direct IP:Port Joiner for Local Multiplayer (Android + Desktop on same Wi-Fi/Hotspot) */}
      {mode === 'local' && (
        <div className="rounded-xl bg-[#121722] border border-white/10 p-4 space-y-3">
          <div className="text-xs font-semibold text-white">
            Direct IP / Hotspot Join (Same Wi-Fi or Mobile Hotspot)
          </div>
          <p className="text-[11px] text-slate-400">
            Browser security restricts automatic UDP LAN broadcast discovery across mobile devices. Share the Host IP & Port above and connect directly below.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              value={directIp}
              onChange={(e) => setDirectIp(e.target.value)}
              placeholder="Host IP (e.g. 192.168.43.1)"
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
            />
            <input
              type="text"
              value={directPort}
              onChange={(e) => setDirectPort(e.target.value)}
              placeholder="Port (3000)"
              className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
            />
            <button
              type="button"
              onClick={handleSearchDirectLanIp}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              Scan IP
            </button>
            <button
              type="button"
              onClick={() => {
                if (!directIp.trim()) return;
                const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
                const wsUrl = `${proto}://${directIp.trim()}:${directPort.trim() || '3000'}/ws`;
                const target = directServersFound[0] || {
                  id: directServerId.trim(),
                  name: `LAN (${directIp.trim()})`,
                  region: preferredRegion,
                  ownerLeid: null,
                  ownerDisplay: 'Local Host',
                  visibility: directPasscode ? 'private' : 'public',
                  hasPasscode: Boolean(directPasscode),
                  allowInviteBypass: false,
                  mapId: 'desert_base',
                  mode: 'tdm',
                  maxPlayers: 10,
                  playerCount: 1,
                  botCount: 0,
                  botDifficulty: 'Medium',
                  matchDurationSec: 300,
                  weaponRestriction: 'all',
                  status: 'in_progress',
                  isLocalLan: true,
                  createdAt: Date.now(),
                };
                if (!target.id) {
                  setError('Click Scan IP first or enter a Server ID.');
                  return;
                }
                onJoinOnlineServer(target, directPasscode || undefined, wsUrl);
              }}
              className="px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
            >
              Connect IP
            </button>
          </div>

          {directServersFound.length > 0 && (
            <div className="space-y-2 pt-2">
              {directServersFound.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-[#0B0E14] border border-emerald-500/30 text-xs"
                >
                  <div>
                    <strong className="text-white">{s.name}</strong> · {getMapById(s.mapId).name} ·{' '}
                    {getModeById(s.mode).shortName} ({s.playerCount}/{s.maxPlayers})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
                      const wsUrl = `${proto}://${directIp.trim()}:${directPort.trim() || '3000'}/ws`;
                      onJoinOnlineServer(s, directPasscode || undefined, wsUrl);
                    }}
                    className="px-3 py-1 rounded bg-emerald-500 text-slate-950 font-semibold"
                  >
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Server Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateServer}
          className="rounded-xl bg-[#121722] border border-amber-500/40 p-5 space-y-4"
        >
          <h3 className="font-display font-bold text-lg text-white">
            {mode === 'local' ? 'Host Local LAN / Hotspot Server' : 'Create Online Server'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Server Name</label>
              <input
                type="text"
                required
                value={srvName}
                onChange={(e) => setSrvName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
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
                {GAME_MODES.filter((m) => m.id !== 'bot_match').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'online' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Continent Region</label>
                <select
                  value={srvRegion}
                  onChange={(e) => setSrvRegion(e.target.value as RegionId)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
                >
                  {REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">Max Players (2-16)</label>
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
              <label className="block text-xs text-slate-400 mb-1">Visibility</label>
              <select
                value={srvVisibility}
                onChange={(e) => setSrvVisibility(e.target.value as 'public' | 'private')}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                <option value="public">Public (No Passcode)</option>
                <option value="private">Private (Passcode Protected)</option>
              </select>
            </div>

            {srvVisibility === 'private' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Server Passcode</label>
                <input
                  type="password"
                  required
                  value={srvPasscode}
                  onChange={(e) => setSrvPasscode(e.target.value)}
                  placeholder="Secret passcode"
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">Weapon Restriction</label>
              <select
                value={srvRestriction}
                onChange={(e) =>
                  setSrvRestriction(e.target.value as MultiplayerServerInfo['weaponRestriction'])
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white"
              >
                <option value="all">All Weapons</option>
                <option value="rifles_only">Rifles Only</option>
                <option value="snipers_only">Snipers Only</option>
                <option value="pistols_only">Pistols Only</option>
                <option value="melee_only">Melee Only</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">AI Bots Fill (0-10)</label>
              <input
                type="number"
                min={0}
                max={10}
                value={srvBots}
                onChange={(e) => setSrvBots(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs text-white font-mono-num"
              />
            </div>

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

            <div>
              <label className="block text-xs text-slate-400 mb-1">Duration (seconds)</label>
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
          </div>

          {srvVisibility === 'private' && (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={srvAllowInviteBypass}
                onChange={(e) => setSrvAllowInviteBypass(e.target.checked)}
              />
              <span>Allow invited friends to join without entering the passcode</span>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
            >
              Launch Server & Deploy
            </button>
          </div>
        </form>
      )}

      {/* LEFPS Active Server Browser (Compact cards on Mobile, Expanded table on Tablet/Laptop) */}
      <div className="rounded-xl bg-[#121722] border border-white/10 p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-semibold text-white">
            LEFPS {mode === 'local' ? 'Local LAN' : 'Online'} Server Browser
          </div>
          <span className="text-[11px] font-mono-num text-slate-400">
            {servers.length} active · {deviceCategory} view
          </span>
        </div>

        {deviceCategory === 'MOBILE' ? (
          <div className="space-y-2.5">
            {servers.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-500">
                <Server className="w-6 h-6 mx-auto mb-2 opacity-50" />
                No active {mode === 'local' ? 'local LAN' : 'online'} servers running right now.
              </div>
            )}
            {servers.map((srv) => (
              <div
                key={srv.id}
                className="p-3 rounded-lg bg-[#0B0E14] border border-white/10 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5 truncate">
                    {srv.visibility === 'private' && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    <span className="truncate">{srv.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {getMapById(srv.mapId).name} · <span className="text-amber-300">{getModeById(srv.mode).shortName}</span>
                  </div>
                  <div className="text-[10px] font-mono-num text-slate-500 mt-0.5">
                    Host: {srv.ownerDisplay} · {srv.playerCount}/{srv.maxPlayers} · {pingMs !== null ? `${pingMs}ms` : '—'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (srv.visibility === 'private') {
                      setPasscodeTarget(srv);
                      setJoinPasscode('');
                    } else {
                      onJoinOnlineServer(srv);
                    }
                  }}
                  className="shrink-0 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
                >
                  Join
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-2.5 px-2">Server Name</th>
                  <th className="py-2.5 px-2">Host</th>
                  <th className="py-2.5 px-2">Region</th>
                  <th className="py-2.5 px-2">Map</th>
                  <th className="py-2.5 px-2">Mode</th>
                  <th className="py-2.5 px-2 text-right">Players</th>
                  <th className="py-2.5 px-2 text-right">Ping</th>
                  <th className="py-2.5 px-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {servers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      <Server className="w-6 h-6 mx-auto mb-2 opacity-50" />
                      No active {mode === 'local' ? 'local LAN' : 'online'} servers running right now. Click{' '}
                      <strong className="text-amber-400">Create Server</strong> to start a live room!
                    </td>
                  </tr>
                )}
                {servers.map((srv) => (
                  <tr key={srv.id} className="border-b border-white/5 hover:bg-white/5">
                    <td className="py-2.5 px-2 font-semibold text-white">
                      <div className="flex items-center gap-1.5">
                        {srv.visibility === 'private' && <Lock className="w-3.5 h-3.5 text-amber-400" />}
                        <span>{srv.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">
                      {srv.ownerDisplay}
                      {srv.ownerLeid && <span className="text-slate-500 ml-1">({srv.ownerLeid})</span>}
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">
                      {srv.isLocalLan ? srv.lanAddress || 'LAN' : srv.region}
                    </td>
                    <td className="py-2.5 px-2 text-slate-300">{getMapById(srv.mapId).name}</td>
                    <td className="py-2.5 px-2 text-amber-300">{getModeById(srv.mode).shortName}</td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-white">
                      {srv.playerCount} / {srv.maxPlayers}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-emerald-400">
                      {pingMs !== null ? `${pingMs} ms` : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          if (srv.visibility === 'private') {
                            setPasscodeTarget(srv);
                            setJoinPasscode('');
                          } else {
                            onJoinOnlineServer(srv);
                          }
                        }}
                        className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold"
                      >
                        Join
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Private Passcode Modal */}
      {passcodeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-xl bg-[#121722] border border-white/15 p-5 space-y-3">
            <h4 className="font-display font-bold text-lg text-white">Private Server Passcode</h4>
            <p className="text-xs text-slate-400">
              Enter passcode to join <strong>{passcodeTarget.name}</strong>
            </p>
            <input
              type="password"
              value={joinPasscode}
              onChange={(e) => setJoinPasscode(e.target.value)}
              placeholder="Passcode"
              className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasscodeTarget(null)}
                className="px-3 py-1.5 rounded bg-slate-800 text-xs text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onJoinOnlineServer(passcodeTarget, joinPasscode);
                  setPasscodeTarget(null);
                }}
                className="px-4 py-1.5 rounded bg-amber-500 text-slate-950 font-semibold text-xs"
              >
                Connect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
