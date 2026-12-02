import { DEFAULT_LAN_PORT } from '../shared/lanAddress.ts';
import type { BotDifficulty, GameModeId, MapId } from '../shared/types.ts';
import { LanHostServer } from '../backend/localLan/lanHostServer.ts';

/**
 * Standalone Offline LEFPS Local LAN Host Runtime.
 * Runs completely offline without internet, Firebase, or cloud databases.
 * Usage: npx tsx src/localHost/standaloneLanHost.ts
 */
async function main() {
  const port = Number(process.env.LAN_PORT || DEFAULT_LAN_PORT);
  const serverName = process.env.LAN_SERVER_NAME || 'LEFPS Dedicated LAN Host';
  const hostNickname = process.env.LAN_HOST_NAME || 'LAN-Host';
  const mapId = (process.env.LAN_MAP || 'desert_base') as MapId;
  const mode = (process.env.LAN_MODE || 'tdm') as GameModeId;
  const maxPlayers = Number(process.env.LAN_MAX_PLAYERS || 10);
  const botCount = Number(process.env.LAN_BOTS || 2);
  const botDifficulty = (process.env.LAN_BOT_DIFFICULTY || 'Medium') as BotDifficulty;
  const passcode = process.env.LAN_PASSCODE || '';

  const srv = new LanHostServer({
    serverName,
    hostNickname,
    port,
    maxPlayers,
    mapId,
    mode,
    matchDurationSec: 300,
    visibility: passcode ? 'private' : 'public',
    passcode,
    allowBots: botCount > 0,
    botCount,
    botDifficulty,
  });

  const room = await srv.start();
  console.log('==============================================');
  console.log('LEFPS LOCAL SERVER');
  console.log(`Host: ${room.hostNickname}`);
  console.log(`Network: ${room.networkType.toUpperCase()}`);
  console.log(`Local IP: ${room.localIp}`);
  console.log(`All LAN IPs: ${room.allLocalIps.join(', ')}`);
  console.log(`Port: ${room.port}`);
  console.log(`Address: ${room.address}`);
  console.log(`UDP Discovery Port: ${srv.discoveryPort}`);
  console.log(`Status: HOSTING`);
  console.log('==============================================');

  const shutdown = async () => {
    await srv.stop('HOST DISCONNECTED');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start standalone LEFPS LAN host:', err);
  process.exit(1);
});
