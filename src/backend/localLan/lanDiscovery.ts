import dgram from 'node:dgram';
import { LAN_DISCOVERY_PORT, LEFPS_LOCAL_GAME_VERSION } from '../../shared/lanAddress.ts';
import type { DiscoveredLanServer } from '../../shared/types.ts';
import { computeBroadcastAddresses, detectLocalNetworkInterfaces } from './lanNetworkInterfaces.ts';

export const DISCOVERY_PROBE_MAGIC = 'LEFPS_DISCOVER_V1';

export async function discoverLanServers(options?: {
  ports?: number[];
  timeoutMs?: number;
}): Promise<DiscoveredLanServer[]> {
  const ports = options?.ports?.length ? options.ports : [LAN_DISCOVERY_PORT];
  const timeoutMs = Math.max(400, Math.min(4000, options?.timeoutMs ?? 1200));
  const interfaces = detectLocalNetworkInterfaces();
  const broadcastAddrs = computeBroadcastAddresses(interfaces);

  return new Promise((resolve) => {
    const found = new Map<string, DiscoveredLanServer>();
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    let closed = false;

    const finish = () => {
      if (closed) return;
      closed = true;
      try {
        socket.close();
      } catch {
        // ignore already closed
      }
      resolve(Array.from(found.values()));
    };

    const sentAt = Date.now();

    socket.on('error', () => {
      finish();
    });

    socket.on('message', (msg, rinfo) => {
      try {
        const parsed = JSON.parse(msg.toString('utf8'));
        if (parsed?.magic !== 'LEFPS_ANNOUNCE_V1' || !parsed.serverId) return;
        const rtt = Math.max(1, Date.now() - sentAt);
        const localIp = String(parsed.localIp || rinfo.address);
        const port = Number(parsed.port || 7777);
        const key = `${parsed.serverId}@${localIp}:${port}`;
        found.set(key, {
          serverId: String(parsed.serverId),
          serverName: String(parsed.serverName || 'LEFPS Local Server'),
          hostNickname: String(parsed.hostNickname || 'Host'),
          localIp,
          port,
          address: `${localIp}:${port}`,
          networkType: parsed.networkType || 'wifi',
          mapId: parsed.mapId,
          mode: parsed.mode,
          playerCount: Number(parsed.playerCount || 0),
          maxPlayers: Number(parsed.maxPlayers || 10),
          hasPasscode: Boolean(parsed.hasPasscode),
          locked: Boolean(parsed.locked),
          status: parsed.status === 'in_progress' ? 'in_progress' : 'lobby',
          gameVersion: String(parsed.gameVersion || LEFPS_LOCAL_GAME_VERSION),
          pingMs: rtt,
        });
      } catch {
        // ignore malformed non-LEFPS UDP packets
      }
    });

    socket.bind(0, () => {
      try {
        socket.setBroadcast(true);
        const payload = Buffer.from(
          JSON.stringify({ magic: DISCOVERY_PROBE_MAGIC, version: LEFPS_LOCAL_GAME_VERSION })
        );
        for (const p of ports) {
          for (const addr of broadcastAddrs) {
            socket.send(payload, 0, payload.length, p, addr, () => {
              // Ignore per-interface send errors (e.g., ENETUNREACH without default route)
            });
          }
        }
      } catch {
        finish();
      }
    });

    setTimeout(finish, timeoutMs);
  });
}
