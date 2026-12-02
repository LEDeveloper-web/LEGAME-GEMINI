import { Router } from 'express';
import { getAccountByLeid, getRecentMatches } from '../accounts/service.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth/middleware.ts';
import { sanitizeString } from '../security/rateLimit.ts';
import {
  getServerById,
  heartbeatServer,
  listActiveServers,
  toPublicServerInfo,
} from '../servers/manager.ts';

export const multiplayerCoordRouter = Router();

multiplayerCoordRouter.get('/status', optionalAuth, (_req, res) => {
  const onlineServers = listActiveServers({ localOnly: false });
  const localServers = listActiveServers({ localOnly: true });
  res.json({
    ok: true,
    wsPath: '/ws',
    activeOnlineServers: onlineServers.length,
    activeLocalServers: localServers.length,
    timestamp: Date.now(),
  });
});

multiplayerCoordRouter.post('/authorize-join', requireAuth, (req: AuthRequest, res) => {
  const serverId = sanitizeString(req.body?.serverId, 40);
  const srv = getServerById(serverId);
  if (!srv) {
    return res.status(404).json({ error: 'Server is offline or unavailable.' });
  }
  res.json({
    authorized: true,
    leid: req.account!.leid,
    wsPath: '/ws',
    server: toPublicServerInfo(srv),
  });
});

multiplayerCoordRouter.post('/heartbeat', requireAuth, (req: AuthRequest, res) => {
  const serverId = sanitizeString(req.body?.serverId, 40);
  const ok = heartbeatServer(serverId);
  if (!ok) {
    return res.status(404).json({ error: 'Server not active.' });
  }
  res.json({ ok: true, timestamp: Date.now() });
});

export const statisticsRouter = Router();

statisticsRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const history = await getRecentMatches(req.account!.id);
    const acc = req.account!;
    const kd = acc.deaths > 0 ? Math.round((acc.kills / acc.deaths) * 100) / 100 : acc.kills;
    const winRate = acc.totalMatches > 0 ? Math.round((acc.wins / acc.totalMatches) * 1000) / 10 : 0;
    res.json({
      leid: acc.leid,
      stats: {
        level: acc.level,
        xp: acc.xp,
        totalMatches: acc.totalMatches,
        wins: acc.wins,
        losses: acc.losses,
        kills: acc.kills,
        deaths: acc.deaths,
        kd,
        winRate,
        favoriteMode: acc.favoriteMode,
        favoriteWeapon: acc.favoriteWeapon,
      },
      history,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load statistics.' });
  }
});

statisticsRouter.get('/:leid', async (req, res) => {
  try {
    const leid = sanitizeString(req.params.leid, 24);
    if (!/^LEID-\d+$/i.test(leid)) {
      return res.status(400).json({ error: 'Invalid LEID format.' });
    }
    const profile = await getAccountByLeid(leid);
    if (!profile) {
      return res.status(404).json({ error: 'Operator not found.' });
    }
    const history = await getRecentMatches(profile.id);
    res.json({
      leid: profile.leid,
      displayName: profile.displayName,
      level: profile.level,
      xp: profile.xp,
      totalMatches: profile.totalMatches,
      wins: profile.wins,
      losses: profile.losses,
      kills: profile.kills,
      deaths: profile.deaths,
      history,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load statistics.' });
  }
});
