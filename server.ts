import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { accountsRouter } from './src/backend/accounts/routes.ts';
import { deviceServerRouter } from './src/backend/deviceServer/index.ts';
import { deviceRouteEnforcementMiddleware } from './src/backend/deviceServer/deviceVerification.ts';
import { friendsRouter } from './src/backend/friends/routes.ts';
import { leaderboardsRouter } from './src/backend/leaderboards/routes.ts';
import { localLanRouter } from './src/backend/localLan/routes.ts';
import { attachMultiplayerWebSocket } from './src/backend/multiplayer/wsServer.ts';
import { serversRouter } from './src/backend/servers/routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const rawPort = process.env.DEFAULT_APP_PORT
    ? Number(process.env.DEFAULT_APP_PORT)
    : process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? 3000
    : Number(process.env.PORT || 3000);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'LEFPS', developer: 'LEGAME', timestamp: Date.now() });
  });

  // Central Device Server (backend service + modular /device_server/api/* endpoints)
  app.use('/device_server', deviceServerRouter);

  // Unified API mounts for backward compatibility & direct LAN host clients
  app.use('/api/accounts', accountsRouter);
  app.use('/api/friends', friendsRouter);
  app.use('/api/leaderboards', leaderboardsRouter);
  app.use('/api/local-lan', localLanRouter);
  app.use('/api', serversRouter);

  // Enforce strict server-side device -> URL verification before serving device interfaces
  app.use(deviceRouteEnforcementMiddleware);

  const httpServer = http.createServer(app);
  attachMultiplayerWebSocket(httpServer);

  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReadyPromise = createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    }).then((vite) => {
      viteMiddleware = vite.middlewares;
      return vite;
    });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReadyPromise;
        }
        if (viteMiddleware) {
          return viteMiddleware(req, res, next);
        }
        return next();
      } catch (err) {
        return next(err);
      }
    });

    void viteReadyPromise.catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
      process.exit(1);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`LEFPS Central Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
