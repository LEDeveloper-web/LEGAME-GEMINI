import { Router } from 'express';
import { getMapById } from '../../shared/maps.ts';
import { getModeById } from '../../shared/modes.ts';
import { REGIONS } from '../../shared/regions.ts';
import type { BotDifficulty, GameModeId, MapId, MultiplayerServerInfo, RegionId } from '../../shared/types.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth/middleware.ts';
import { rateLimit, sanitizeString } from '../security/rateLimit.ts';
import {
  createManagedServer,
  getLocalLanAddresses,
  getServerById,
  listActiveServers,
  toPublicServerInfo,
} from './manager.ts';

const VALID_REGIONS = new Set<string>(REGIONS.map((r) => r.id));

export const serversRouter = Router();

serversRouter.get('/regions/ping', (_req, res) => {
  res.json({ ok: true, serverTime: Date.now() });
});

serversRouter.get('/local/network-info', (_req, res) => {
  const ips = getLocalLanAddresses();
  const port = Number(process.env.PORT || 3000);
  res.json({
    ips,
    port,
    joinUrls: ips.map((ip) => `http://${ip}:${port}`),
    wsUrls: ips.map((ip) => `ws://${ip}:${port}/ws`),
  });
});

serversRouter.get('/servers', optionalAuth, (req, res) => {
  const region = sanitizeString(req.query.region, 32);
  const search = sanitizeString(req.query.search, 40);
  const localOnly = req.query.local === 'true';

  const servers = listActiveServers({
    region: region || undefined,
    search: search || undefined,
    localOnly,
  });

  res.json({ servers });
});

serversRouter.get('/servers/:id', (req, res) => {
  const srv = getServerById(sanitizeString(req.params.id, 40));
  if (!srv) {
    return res.status(404).json({ error: 'Server is offline or does not exist.' });
  }
  res.json({ server: toPublicServerInfo(srv) });
});

serversRouter.post('/servers', rateLimit(10, 60_000), requireAuth, (req: AuthRequest, res) => {
  const name = sanitizeString(req.body?.name, 36);
  const rawRegion = sanitizeString(req.body?.region, 32);
  const region: RegionId = VALID_REGIONS.has(rawRegion) ? (rawRegion as RegionId) : req.account!.region;
  const visibility = req.body?.visibility === 'private' ? 'private' : 'public';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim().slice(0, 32) : '';
  const allowInviteBypass = Boolean(req.body?.allowInviteBypass);
  const mapSpec = getMapById(sanitizeString(req.body?.mapId, 32) as MapId);
  const modeSpec = getModeById(sanitizeString(req.body?.mode, 32) as GameModeId);
  const maxPlayers = Math.max(2, Math.min(16, Number(req.body?.maxPlayers) || 10));
  const botCount = Math.max(0, Math.min(10, Number(req.body?.botCount) || 0));
  const botDifficulty = (['Easy', 'Medium', 'Hard', 'Veteran'].includes(String(req.body?.botDifficulty))
    ? req.body.botDifficulty
    : 'Medium') as BotDifficulty;
  const matchDurationSec = Math.max(60, Math.min(1200, Number(req.body?.matchDurationSec) || modeSpec.defaultDurationSec));
  const weaponRestriction = (['all', 'rifles_only', 'pistols_only', 'snipers_only', 'melee_only'].includes(
    String(req.body?.weaponRestriction)
  )
    ? req.body.weaponRestriction
    : 'all') as MultiplayerServerInfo['weaponRestriction'];

  if (visibility === 'private' && passcode.length < 2) {
    return res.status(400).json({ error: 'Private servers require a passcode (at least 2 characters).' });
  }

  const srv = createManagedServer({
    name: name || `${req.account!.displayName}'s Server`,
    region,
    ownerAccount: req.account!,
    visibility,
    passcode,
    allowInviteBypass,
    mapId: mapSpec.id,
    mode: modeSpec.id,
    maxPlayers,
    botCount,
    botDifficulty,
    matchDurationSec,
    weaponRestriction,
    isLocalLan: false,
    persistentDedicated: Boolean(req.body?.persistentDedicated),
  });

  res.status(201).json({ server: toPublicServerInfo(srv) });
});

serversRouter.post('/local/servers', rateLimit(15, 60_000), optionalAuth, (req: AuthRequest, res) => {
  const name = sanitizeString(req.body?.name, 36);
  const visibility = req.body?.visibility === 'private' ? 'private' : 'public';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim().slice(0, 32) : '';
  const mapSpec = getMapById(sanitizeString(req.body?.mapId, 32) as MapId);
  const modeSpec = getModeById(sanitizeString(req.body?.mode, 32) as GameModeId);
  const maxPlayers = Math.max(2, Math.min(16, Number(req.body?.maxPlayers) || 10));
  const botCount = Math.max(0, Math.min(10, Number(req.body?.botCount) || 2));
  const botDifficulty = (['Easy', 'Medium', 'Hard', 'Veteran'].includes(String(req.body?.botDifficulty))
    ? req.body.botDifficulty
    : 'Medium') as BotDifficulty;

  const srv = createManagedServer({
    name: name || 'Local LAN Match',
    region: req.account?.region || 'North America',
    ownerAccount: req.account || null,
    visibility,
    passcode,
    allowInviteBypass: false,
    mapId: mapSpec.id,
    mode: modeSpec.id,
    maxPlayers,
    botCount,
    botDifficulty,
    matchDurationSec: modeSpec.defaultDurationSec,
    weaponRestriction: 'all',
    isLocalLan: true,
    persistentDedicated: true,
  });

  res.status(201).json({ server: toPublicServerInfo(srv) });
});
