import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import {
  DEFAULT_LAN_PORT,
  LAN_DISCOVERY_PORT,
  parseLocalAddressInput,
} from '../../shared/lanAddress.ts';
import type {
  BotDifficulty,
  DiscoveredLanServer,
  GameModeId,
  MapId,
} from '../../shared/types.ts';
import { optionalAuth, type AuthRequest } from '../auth/middleware.ts';
import { rateLimit, sanitizeString } from '../security/rateLimit.ts';
import { discoverLanServers } from './lanDiscovery.ts';
import { LanHostServer } from './lanHostServer.ts';
import { detectLocalNetworkInterfaces } from './lanNetworkInterfaces.ts';

let activeLanHost: LanHostServer | null = null;

function isCloudHostedEnvironment(hostHeader: string): boolean {
  const host = hostHeader.split(':')[0].toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1') return false;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
  return host.endsWith('.run.app') || host.includes('.');
}

function safeTokenEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export const localLanRouter = Router();

localLanRouter.get('/network-info', (req, res) => {
  const interfaces = detectLocalNetworkInterfaces();
  const primary = interfaces[0] || null;
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const activeRoom =
    activeLanHost && activeLanHost.getRoomInfo().status !== 'stopped'
      ? activeLanHost.getRoomInfo()
      : null;

  res.json({
    primaryIp: primary?.address || null,
    networkType: primary?.networkType || 'unknown',
    interfaces,
    defaultPort: DEFAULT_LAN_PORT,
    discoveryPort: LAN_DISCOVERY_PORT,
    isCloudHosted: isCloudHostedEnvironment(hostHeader),
    activeHost: activeRoom,
  });
});

localLanRouter.get('/host/status', (_req, res) => {
  if (!activeLanHost) {
    return res.json({ active: false, room: null });
  }
  const room = activeLanHost.getRoomInfo();
  if (room.status === 'stopped') {
    activeLanHost = null;
    return res.json({ active: false, room: null });
  }
  res.json({ active: true, room });
});

localLanRouter.post(
  '/host/start',
  rateLimit(12, 60_000),
  optionalAuth,
  async (req: AuthRequest, res) => {
    try {
      if (activeLanHost && activeLanHost.getRoomInfo().status !== 'stopped') {
        return res.status(409).json({
          error: `A local server is already hosting on ${activeLanHost.localIp}:${activeLanHost.port}. Stop it first before starting another.`,
          room: activeLanHost.getRoomInfo(),
        });
      }

      const serverName = sanitizeString(req.body?.serverName, 36) || 'LEFPS Local Match';
      const hostNickname =
        sanitizeString(req.body?.hostNickname, 24) ||
        req.account?.displayName ||
        'LocalHost';
      const rawPort = req.body?.port === undefined ? DEFAULT_LAN_PORT : Number(req.body.port);
      if (!Number.isInteger(rawPort) || rawPort < 1024 || rawPort > 65535) {
        return res.status(400).json({ error: 'Port must be between 1024 and 65535 (default 7777).' });
      }
      const maxPlayers = Math.max(2, Math.min(16, Number(req.body?.maxPlayers) || 10));
      const mapId = (sanitizeString(req.body?.mapId, 32) || 'desert_base') as MapId;
      const mode = (sanitizeString(req.body?.mode, 32) || 'tdm') as GameModeId;
      const matchDurationSec = Math.max(60, Math.min(1200, Number(req.body?.matchDurationSec) || 300));
      const visibility = req.body?.visibility === 'private' ? 'private' : 'public';
      const passcode =
        typeof req.body?.passcode === 'string' ? req.body.passcode.trim().slice(0, 32) : '';
      const allowBots = Boolean(req.body?.allowBots);
      const botCount = allowBots ? Math.max(0, Math.min(10, Number(req.body?.botCount ?? 2))) : 0;
      const botDifficulty = (
        ['Easy', 'Medium', 'Hard', 'Veteran'].includes(String(req.body?.botDifficulty))
          ? req.body.botDifficulty
          : 'Medium'
      ) as BotDifficulty;

      if (visibility === 'private' && passcode.length < 1) {
        return res.status(400).json({ error: 'Private local rooms require a passcode.' });
      }

      const srv = new LanHostServer({
        serverName,
        hostNickname,
        hostLeid: req.account?.leid || null,
        port: rawPort,
        maxPlayers,
        mapId,
        mode,
        matchDurationSec,
        visibility,
        passcode,
        allowBots,
        botCount,
        botDifficulty,
      });

      const room = await srv.start();
      activeLanHost = srv;

      res.status(201).json({
        ok: true,
        room,
        hostToken: srv.hostToken,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/EADDRINUSE/i.test(msg)) {
        return res.status(409).json({
          error: `Port ${req.body?.port || DEFAULT_LAN_PORT} is already in use on this device.`,
        });
      }
      res.status(500).json({ error: 'Unable to start local LAN host server.' });
    }
  }
);

localLanRouter.post('/host/stop', async (req, res) => {
  if (!activeLanHost) {
    return res.json({ ok: true, stopped: false });
  }
  const token = typeof req.body?.hostToken === 'string' ? req.body.hostToken : '';
  if (!token || !safeTokenEquals(token, activeLanHost.hostToken)) {
    return res.status(403).json({ error: 'Valid host token required to stop the local server.' });
  }
  const target = activeLanHost;
  activeLanHost = null;
  await target.stop('HOST DISCONNECTED');
  res.json({ ok: true, stopped: true });
});

localLanRouter.post('/discover', rateLimit(20, 60_000), async (req, res) => {
  const customPort = Number(req.body?.port);
  const discoveryPorts = [LAN_DISCOVERY_PORT];
  if (Number.isInteger(customPort) && customPort >= 1024 && customPort < 65535) {
    const dp = customPort + 1;
    if (!discoveryPorts.includes(dp)) discoveryPorts.push(dp);
  }

  const discovered = await discoverLanServers({ ports: discoveryPorts, timeoutMs: 1100 });
  const results = new Map<string, DiscoveredLanServer>();
  for (const s of discovered) {
    results.set(`${s.serverId}@${s.localIp}:${s.port}`, s);
  }

  // Also include our own running local host if active on this device
  if (activeLanHost && activeLanHost.getRoomInfo().status !== 'stopped') {
    const room = activeLanHost.getRoomInfo();
    const key = `${room.serverId}@${room.localIp}:${room.port}`;
    if (!results.has(key)) {
      results.set(key, {
        serverId: room.serverId,
        serverName: room.serverName,
        hostNickname: room.hostNickname,
        localIp: room.localIp,
        port: room.port,
        address: room.address,
        networkType: room.networkType,
        mapId: room.mapId,
        mode: room.mode,
        playerCount: room.playerCount,
        maxPlayers: room.maxPlayers,
        hasPasscode: room.hasPasscode,
        locked: room.locked,
        status: room.status === 'in_progress' ? 'in_progress' : 'lobby',
        gameVersion: room.gameVersion,
        pingMs: 1,
      });
    }
  }

  res.json({
    servers: Array.from(results.values()),
    method: 'udp_broadcast',
  });
});

localLanRouter.post('/probe', rateLimit(30, 60_000), async (req, res) => {
  const parsed = parseLocalAddressInput(
    String(req.body?.ip || ''),
    req.body?.port !== undefined ? String(req.body.port) : undefined
  );
  if (!parsed.ok) {
    return res.status(400).json({ reachable: false, errorCode: 'INVALID_ADDRESS', error: parsed.error });
  }

  // Block probing public internet IPs from backend to avoid SSRF — permit RFC1918 & loopback LAN targets
  const isLanOrLoopback =
    parsed.ip === '127.0.0.1' ||
    parsed.ip.startsWith('192.168.') ||
    parsed.ip.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(parsed.ip);
  if (!isLanOrLoopback) {
    return res.status(400).json({
      reachable: false,
      errorCode: 'NON_LAN_IP',
      error: 'Only local LAN / Hotspot IPv4 addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x, or 127.0.0.1) are permitted.',
    });
  }

  const t0 = Date.now();
  try {
    const resp = await fetch(`${parsed.httpUrl}/local/info`, {
      signal: AbortSignal.timeout(2200),
    });
    const rtt = Math.max(1, Date.now() - t0);
    if (!resp.ok) {
      return res.status(502).json({
        reachable: false,
        errorCode: 'SERVER_OFFLINE',
        error: `Server offline or invalid response at ${parsed.address}.`,
      });
    }
    const data = await resp.json();
    if (!data?.room?.serverId) {
      return res.status(502).json({
        reachable: false,
        errorCode: 'NOT_LEFPS_SERVER',
        error: `Endpoint ${parsed.address} is not an active LEFPS local server.`,
      });
    }
    return res.json({
      reachable: true,
      pingMs: rtt,
      address: parsed.address,
      wsUrl: parsed.wsUrl,
      room: data.room,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const causeCode = (err as { cause?: { code?: string }; name?: string })?.cause?.code || (err as { name?: string })?.name || '';
    if (causeCode === 'TimeoutError' || /abort|timeout/i.test(msg)) {
      return res.status(504).json({
        reachable: false,
        errorCode: 'NETWORK_TIMEOUT',
        error: `Network timeout reaching ${parsed.address}.`,
      });
    }
    if (causeCode === 'ECONNREFUSED' || /ECONNREFUSED/i.test(msg)) {
      return res.status(502).json({
        reachable: false,
        errorCode: 'CONNECTION_REFUSED',
        error: `Connection refused at ${parsed.address}. Check that the host started hosting on port ${parsed.port}.`,
      });
    }
    return res.status(502).json({
      reachable: false,
      errorCode: 'HOST_UNREACHABLE',
      error: `Host unreachable at ${parsed.address}. Ensure both devices are on the same Wi-Fi or hotspot.`,
    });
  }
});
