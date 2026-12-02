import { Router } from 'express';
import { accountsRouter } from '../accounts/routes.ts';
import { friendsRouter } from '../friends/routes.ts';
import { leaderboardsRouter } from '../leaderboards/routes.ts';
import { serversRouter } from '../servers/routes.ts';
import { getLocalLanAddresses, listActiveServers } from '../servers/manager.ts';
import { localLanRouter } from '../localLan/routes.ts';
import { multiplayerCoordRouter, statisticsRouter } from './multiplayerAndStats.ts';
import { devicesRouter, sessionsRouter } from './sessionsAndDevices.ts';

const localRouter = Router();
localRouter.get('/network-info', (_req, res) => {
  const ips = getLocalLanAddresses();
  const port = Number(process.env.PORT || 3000);
  res.json({
    ips,
    port,
    joinUrls: ips.map((ip) => `http://${ip}:${port}`),
    wsUrls: ips.map((ip) => `ws://${ip}:${port}/ws`),
  });
});
localRouter.get('/servers', (_req, res) => {
  res.json({ servers: listActiveServers({ localOnly: true }) });
});
localRouter.use((req, _res, next) => {
  if (req.method === 'POST' && (req.url === '/servers' || req.url.startsWith('/servers?'))) {
    req.url = '/local' + req.url;
  }
  next();
});
localRouter.use('/', serversRouter);

const serversMountRouter = Router();
serversMountRouter.use((req, _res, next) => {
  if (req.url === '/' || req.url.startsWith('/?')) {
    req.url = '/servers' + req.url.slice(1);
  } else if (
    req.url === '/regions/ping' ||
    req.url.startsWith('/regions/ping?') ||
    req.url.startsWith('/servers') ||
    req.url.startsWith('/local')
  ) {
    // keep as-is
  } else {
    req.url = '/servers' + req.url;
  }
  next();
});
serversMountRouter.use('/', serversRouter);

const invitationsRouter = Router();
invitationsRouter.use((req, _res, next) => {
  if (req.url === '/' || req.url.startsWith('/?')) {
    req.url = '/invites' + req.url.slice(1);
  } else if (req.url === '/send') {
    req.url = '/invite';
  } else if (/^\/\d+\/respond/.test(req.url)) {
    req.url = '/invites' + req.url;
  }
  next();
});
invitationsRouter.use('/', friendsRouter);

export const deviceServerRouter = Router();

// Backend Service Descriptor ONLY (never an administrative dashboard UI)
deviceServerRouter.get('/', (_req, res) => {
  res.json({
    service: 'LEFPS Central Device Server',
    developer: 'LEGAME',
    status: 'operational',
    firebaseProject: 'LEGAME-OFFICIAL-LEFPS',
    modules: [
      '/device_server/api/auth/',
      '/device_server/api/accounts/',
      '/device_server/api/sessions/',
      '/device_server/api/devices/',
      '/device_server/api/servers/',
      '/device_server/api/multiplayer/',
      '/device_server/api/local/',
      '/device_server/api/friends/',
      '/device_server/api/invitations/',
      '/device_server/api/leaderboards/',
      '/device_server/api/statistics/',
    ],
  });
});

deviceServerRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'LEFPS Central Device Server', timestamp: Date.now() });
});

deviceServerRouter.use('/api/auth', accountsRouter);
deviceServerRouter.use('/api/accounts', accountsRouter);
deviceServerRouter.use('/api/sessions', sessionsRouter);
deviceServerRouter.use('/api/devices', devicesRouter);
deviceServerRouter.use('/api/servers', serversMountRouter);
deviceServerRouter.use('/api/multiplayer', multiplayerCoordRouter);
deviceServerRouter.use('/api/local', localRouter);
deviceServerRouter.use('/api/local-lan', localLanRouter);
deviceServerRouter.use('/api/friends', friendsRouter);
deviceServerRouter.use('/api/invitations', invitationsRouter);
deviceServerRouter.use('/api/leaderboards', leaderboardsRouter);
deviceServerRouter.use('/api/statistics', statisticsRouter);
