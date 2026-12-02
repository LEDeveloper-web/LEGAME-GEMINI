import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { resolveAuthFromBearer } from '../auth/middleware.ts';
import {
  authenticatePresence,
  getPresenceBySocket,
  handlePlayerInput,
  handlePlayerReload,
  handlePlayerShoot,
  joinServer,
  leaveServer,
  registerPresence,
  toPublicServerInfo,
  unregisterPresence,
} from '../servers/manager.ts';

export function attachMultiplayerWebSocket(httpServer: HttpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `cli_${randomUUID().slice(0, 10)}`;
    registerPresence(ws, clientId, 'North America');

    ws.send(JSON.stringify({ type: 'welcome', clientId }));

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        const presence = getPresenceBySocket(ws);
        if (!presence) return;
        presence.lastHeartbeat = Date.now();

        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
          return;
        }

        if (msg.type === 'auth') {
          const account = msg.token ? await resolveAuthFromBearer(String(msg.token)) : null;
          const deviceType = typeof msg.deviceType === 'string' ? msg.deviceType.slice(0, 16) : undefined;
          authenticatePresence(ws, account, deviceType);
          if (msg.displayName && !account) {
            presence.displayName = String(msg.displayName).slice(0, 24);
          }
          ws.send(JSON.stringify({ type: 'auth_ok', leid: account?.leid || null }));
          return;
        }

        if (msg.type === 'join_server') {
          const res = joinServer({
            serverId: String(msg.serverId || ''),
            presence,
            passcode: msg.passcode ? String(msg.passcode) : undefined,
            weaponId: msg.weaponId ? String(msg.weaponId) : undefined,
          });
          if (!res.ok) {
            ws.send(JSON.stringify({ type: 'join_error', error: res.error }));
          } else {
            ws.send(
              JSON.stringify({
                type: 'joined_server',
                server: toPublicServerInfo(res.server),
                playerId: res.actor.id,
                team: res.actor.team,
                spawn: { x: res.actor.x, y: res.actor.y, z: res.actor.z },
              })
            );
          }
          return;
        }

        if (msg.type === 'leave_server') {
          if (presence.serverId) {
            leaveServer(presence.serverId, presence.clientId);
          }
          return;
        }

        if (msg.type === 'input' && presence.serverId) {
          handlePlayerInput(presence.serverId, presence.clientId, {
            x: Number(msg.x) || 0,
            y: Number(msg.y) || 0,
            z: Number(msg.z) || 0,
            yaw: Number(msg.yaw) || 0,
            pitch: Number(msg.pitch) || 0,
            crouching: Boolean(msg.crouching),
            weaponId: msg.weaponId ? String(msg.weaponId) : undefined,
          });
          return;
        }

        if (msg.type === 'shoot' && presence.serverId) {
          handlePlayerShoot(presence.serverId, presence.clientId, {
            yaw: Number(msg.yaw) || 0,
            pitch: Number(msg.pitch) || 0,
            ads: Boolean(msg.ads),
          });
          return;
        }

        if (msg.type === 'reload' && presence.serverId) {
          handlePlayerReload(presence.serverId, presence.clientId);
          return;
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      unregisterPresence(ws);
    });
  });

  return wss;
}
