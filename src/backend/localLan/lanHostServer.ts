import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import dgram from 'node:dgram';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_LAN_PORT,
  LEFPS_LOCAL_GAME_VERSION,
} from '../../shared/lanAddress.ts';
import { getMapById } from '../../shared/maps.ts';
import { getModeById } from '../../shared/modes.ts';
import {
  EYE_HEIGHT_CROUCH,
  EYE_HEIGHT_STAND,
  PLAYER_HEIGHT_STAND,
  computeLookDirection,
  hasLineOfSight,
  raycastActorHit,
  raycastMapDistance,
  resolvePlayerCollisions,
} from '../../shared/physics.ts';
import type {
  BotDifficulty,
  GameModeId,
  KillFeedEntry,
  LanLobbyPlayer,
  LanNetworkInterfaceType,
  LanRoomInfo,
  MapId,
  MapSpec,
  MatchSnapshot,
  NetPlayerState,
  TeamId,
} from '../../shared/types.ts';
import { ARMS_RACE_LADDER, WEAPONS, getWeaponById } from '../../shared/weapons.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { DISCOVERY_PROBE_MAGIC } from './lanDiscovery.ts';
import { detectLocalNetworkInterfaces } from './lanNetworkInterfaces.ts';

export interface LanHostConfig {
  serverName: string;
  hostNickname: string;
  hostLeid?: string | null;
  port?: number;
  maxPlayers: number;
  mapId: MapId;
  mode: GameModeId;
  matchDurationSec: number;
  visibility: 'public' | 'private';
  passcode?: string;
  allowBots: boolean;
  botCount?: number;
  botDifficulty: BotDifficulty;
}

interface LanClientSession {
  id: string;
  ws: WebSocket;
  nickname: string;
  leid: string | null;
  team: TeamId;
  isHost: boolean;
  pingMs: number;
  weaponId: string;
  joinedAt: number;
}

interface LanActor extends NetPlayerState {
  ws?: WebSocket;
  joinedAt: number;
  lastFireAt: number;
  magAmmo: number;
  reserveAmmo: number;
  slotAmmo: Record<string, { mag: number; reserve: number }>;
  reloadingUntil: number;
  respawnAt: number;
  lastValidX: number;
  lastValidZ: number;
  lastInputAt: number;
  aiTargetX: number;
  aiTargetZ: number;
  aiNextDecisionAt: number;
  interacting: boolean;
}

function safeTokenMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export class LanHostServer {
  public readonly serverId: string;
  public readonly hostToken: string;
  public readonly port: number;
  public readonly discoveryPort: number;
  public readonly localIp: string;
  public readonly allLocalIps: string[];
  public readonly networkType: LanNetworkInterfaceType;

  private serverName: string;
  private hostNickname: string;
  private mapId: MapId;
  private mapSpec: MapSpec;
  private mode: GameModeId;
  private maxPlayers: number;
  private allowBots: boolean;
  private botCount: number;
  private botDifficulty: BotDifficulty;
  private matchDurationSec: number;
  private visibility: 'public' | 'private';
  private passcodeHash: string | null;
  private locked = false;
  private status: 'lobby' | 'in_progress' | 'stopped' = 'lobby';

  private httpServer: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private udpSocket: dgram.Socket | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = Date.now();

  private clients = new Map<string, LanClientSession>();
  private actors = new Map<string, LanActor>();

  private timeRemainingSec = 300;
  private alphaScore = 0;
  private bravoScore = 0;
  private roundNumber = 1;
  private matchEnded = false;
  private matchEndAt = 0;
  private winnerText: string | null = null;
  private bombState: MatchSnapshot['bombState'];
  private flags: MatchSnapshot['flags'];
  private bombPlantProgress = 0;
  private bombDefuseProgress = 0;
  private bombSiteInRange: 'A' | 'B' | null = null;

  constructor(config: LanHostConfig) {
    this.serverId = `lan_${randomUUID().slice(0, 8)}`;
    this.hostToken = randomBytes(24).toString('hex');
    this.port = Math.max(1024, Math.min(65535, Number(config.port) || DEFAULT_LAN_PORT));
    this.discoveryPort = this.port + 1 <= 65535 ? this.port + 1 : 7778;

    const ifaces = detectLocalNetworkInterfaces();
    this.localIp = ifaces[0]?.address || '127.0.0.1';
    this.allLocalIps = ifaces.length > 0 ? ifaces.map((i) => i.address) : ['127.0.0.1'];
    this.networkType = ifaces[0]?.networkType || 'unknown';

    this.serverName = config.serverName.trim().slice(0, 36) || 'LEFPS Local Server';
    this.hostNickname = config.hostNickname.trim().slice(0, 24) || 'Host';
    this.mapSpec = getMapById(config.mapId);
    this.mapId = this.mapSpec.id;
    const modeSpec = getModeById(config.mode);
    this.mode = modeSpec.id === 'bot_match' || modeSpec.id === 'zombie' || modeSpec.id === 'training' ? 'tdm' : modeSpec.id;
    this.maxPlayers = Math.max(2, Math.min(16, Number(config.maxPlayers) || 10));
    this.allowBots = Boolean(config.allowBots);
    this.botCount = this.allowBots ? Math.max(0, Math.min(10, Number(config.botCount ?? 2))) : 0;
    this.botDifficulty = config.botDifficulty || 'Medium';
    this.matchDurationSec = Math.max(60, Math.min(1200, Number(config.matchDurationSec) || modeSpec.defaultDurationSec));
    this.visibility = config.visibility === 'private' && config.passcode?.trim() ? 'private' : 'public';
    this.passcodeHash =
      this.visibility === 'private' && config.passcode?.trim()
        ? hashPassword(config.passcode.trim())
        : null;

    this.timeRemainingSec = this.matchDurationSec;
    this.bombState = this.initialBombState();
    this.flags = this.initialFlagsState();
  }

  private initialBombState(): MatchSnapshot['bombState'] {
    return {
      planted: false,
      site: null,
      x: this.mapSpec.bombSiteA.x,
      y: 0,
      z: this.mapSpec.bombSiteA.z,
      fuseRemainingSec: 35,
      defusingBy: null,
    };
  }

  private initialFlagsState(): MatchSnapshot['flags'] {
    return {
      alpha: { x: this.mapSpec.flagAlpha.x, y: 0, z: this.mapSpec.flagAlpha.z, atBase: true, carrierId: null },
      bravo: { x: this.mapSpec.flagBravo.x, y: 0, z: this.mapSpec.flagBravo.z, atBase: true, carrierId: null },
    };
  }

  public getRoomInfo(): LanRoomInfo {
    const players: LanLobbyPlayer[] = [];
    for (const c of this.clients.values()) {
      players.push({
        id: c.id,
        nickname: c.nickname,
        leid: c.leid,
        team: c.team,
        isHost: c.isHost,
        isBot: false,
        pingMs: c.pingMs,
        weaponId: c.weaponId,
      });
    }
    return {
      serverId: this.serverId,
      serverName: this.serverName,
      hostNickname: this.hostNickname,
      localIp: this.localIp,
      allLocalIps: this.allLocalIps,
      port: this.port,
      address: `${this.localIp}:${this.port}`,
      networkType: this.networkType,
      status: this.status,
      mapId: this.mapId,
      mode: this.mode,
      maxPlayers: this.maxPlayers,
      playerCount: this.clients.size,
      allowBots: this.allowBots,
      botCount: this.botCount,
      botDifficulty: this.botDifficulty,
      matchDurationSec: this.matchDurationSec,
      visibility: this.visibility,
      hasPasscode: Boolean(this.passcodeHash),
      locked: this.locked,
      gameVersion: LEFPS_LOCAL_GAME_VERSION,
      players,
    };
  }

  public async start(): Promise<LanRoomInfo> {
    if (this.httpServer) return this.getRoomInfo();

    this.httpServer = http.createServer((req, res) => {
      // Allow LAN browsers on same Wi-Fi/Hotspot to inspect local server status before WebSocket connect
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const path = (req.url || '/').split('?')[0];
      if (path === '/local/info' || path === '/info') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, room: this.getRoomInfo() }));
        return;
      }
      if (path === '/local/ping' || path === '/ping') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, ts: Date.now(), serverId: this.serverId }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ service: 'LEFPS Local LAN Server', room: this.getRoomInfo() }));
    });

    this.wss = new WebSocketServer({ server: this.httpServer });
    this.wss.on('connection', (ws) => this.handleSocketConnection(ws));

    await new Promise<void>((resolve, reject) => {
      this.httpServer!.once('error', reject);
      this.httpServer!.listen(this.port, '0.0.0.0', () => {
        this.httpServer!.off('error', reject);
        resolve();
      });
    });

    this.startUdpDiscoveryResponder();
    this.lastTickAt = Date.now();
    this.tickTimer = setInterval(() => this.tickMatch(), 50);

    return this.getRoomInfo();
  }

  private startUdpDiscoveryResponder() {
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => {
        // Non-fatal if discovery port is already occupied on same machine
      });
      sock.on('message', (msg, rinfo) => {
        try {
          const raw = msg.toString('utf8');
          const parsed = raw.startsWith('{') ? JSON.parse(raw) : { magic: raw.trim() };
          if (parsed?.magic !== DISCOVERY_PROBE_MAGIC) return;
          const room = this.getRoomInfo();
          const reply = Buffer.from(
            JSON.stringify({
              magic: 'LEFPS_ANNOUNCE_V1',
              serverId: room.serverId,
              serverName: room.serverName,
              hostNickname: room.hostNickname,
              localIp: room.localIp,
              port: room.port,
              networkType: room.networkType,
              mapId: room.mapId,
              mode: room.mode,
              playerCount: room.playerCount,
              maxPlayers: room.maxPlayers,
              hasPasscode: room.hasPasscode,
              locked: room.locked,
              status: room.status === 'in_progress' ? 'in_progress' : 'lobby',
              gameVersion: room.gameVersion,
            })
          );
          sock.send(reply, 0, reply.length, rinfo.port, rinfo.address);
        } catch {
          // ignore malformed probes
        }
      });
      sock.bind(this.discoveryPort, '0.0.0.0', () => {
        try {
          sock.setBroadcast(true);
        } catch {
          // ignore
        }
      });
      this.udpSocket = sock;
    } catch {
      // UDP discovery optional if blocked
    }
  }

  private handleSocketConnection(ws: WebSocket) {
    if (this.status === 'stopped') {
      ws.close(1000, 'Server offline');
      return;
    }

    let clientId: string | null = null;
    ws.send(JSON.stringify({ type: 'lan_welcome', serverId: this.serverId, gameVersion: LEFPS_LOCAL_GAME_VERSION }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));

        if (msg.type === 'ping') {
          if (clientId) {
            const client = this.clients.get(clientId);
            if (client && typeof msg.lastPingMs === 'number' && msg.lastPingMs >= 0) {
              client.pingMs = Math.min(999, Math.round(msg.lastPingMs));
            }
          }
          ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
          return;
        }

        if (msg.type === 'hello') {
          if (this.status === 'stopped') {
            ws.send(JSON.stringify({ type: 'join_error', code: 'SERVER_OFFLINE', error: 'Server offline.' }));
            ws.close();
            return;
          }
          const clientVersion = String(msg.gameVersion || '');
          if (clientVersion !== LEFPS_LOCAL_GAME_VERSION) {
            ws.send(
              JSON.stringify({
                type: 'join_error',
                code: 'INCOMPATIBLE_VERSION',
                error: `Incompatible game version (${clientVersion || 'unknown'}). Required: ${LEFPS_LOCAL_GAME_VERSION}.`,
              })
            );
            ws.close();
            return;
          }

          const isHost = typeof msg.hostToken === 'string' && safeTokenMatch(msg.hostToken, this.hostToken);

          if (!isHost && this.locked) {
            ws.send(JSON.stringify({ type: 'join_error', code: 'ROOM_LOCKED', error: 'Room is locked by host.' }));
            ws.close();
            return;
          }

          if (!isHost && this.clients.size >= this.maxPlayers) {
            ws.send(JSON.stringify({ type: 'join_error', code: 'SERVER_FULL', error: 'Server full.' }));
            ws.close();
            return;
          }

          if (!isHost && this.visibility === 'private' && this.passcodeHash) {
            const pass = typeof msg.passcode === 'string' ? msg.passcode : '';
            if (!pass || !verifyPassword(pass, this.passcodeHash)) {
              ws.send(JSON.stringify({ type: 'join_error', code: 'WRONG_PASSCODE', error: 'Wrong passcode.' }));
              ws.close();
              return;
            }
          }

          const nickname =
            String(msg.nickname || '')
              .trim()
              .slice(0, 24) || (isHost ? this.hostNickname : `Player-${this.clients.size + 1}`);
          const leid = typeof msg.leid === 'string' && msg.leid.trim() ? msg.leid.trim().slice(0, 24) : null;
          const weaponId =
            typeof msg.weaponId === 'string' && WEAPONS.some((w) => w.id === msg.weaponId)
              ? msg.weaponId
              : 'vx47';

          let alphaCount = 0;
          let bravoCount = 0;
          for (const existing of this.clients.values()) {
            if (existing.team === 'alpha') alphaCount += 1;
            if (existing.team === 'bravo') bravoCount += 1;
          }
          const modeSpec = getModeById(this.mode);
          const team: TeamId = modeSpec.teamBased
            ? alphaCount <= bravoCount
              ? 'alpha'
              : 'bravo'
            : 'ffa';

          clientId = `lan_${randomUUID().slice(0, 8)}`;
          const session: LanClientSession = {
            id: clientId,
            ws,
            nickname,
            leid,
            team,
            isHost,
            pingMs: 1,
            weaponId,
            joinedAt: Date.now(),
          };
          this.clients.set(clientId, session);
          if (isHost) {
            this.hostNickname = nickname;
          }

          const room = this.getRoomInfo();
          ws.send(
            JSON.stringify({
              type: 'lobby_joined',
              playerId: clientId,
              isHost,
              room,
            })
          );

          // If match is already active, spawn late joiner immediately
          if (this.status === 'in_progress') {
            const actor = this.spawnClientActor(session);
            ws.send(
              JSON.stringify({
                type: 'match_started',
                room: this.getRoomInfo(),
                playerId: clientId,
                spawn: { x: actor.x, y: actor.y, z: actor.z },
              })
            );
          }

          this.broadcastLobbyUpdate();
          return;
        }

        if (!clientId) return;
        const caller = this.clients.get(clientId);
        if (!caller) return;

        // Host Control Panel Commands
        if (msg.type === 'host_start_match') {
          if (!caller.isHost) return;
          this.startMatch();
          return;
        }

        if (msg.type === 'host_update_settings') {
          if (!caller.isHost) return;
          this.applyHostSettingsUpdate(msg);
          return;
        }

        if (msg.type === 'host_kick_player') {
          if (!caller.isHost) return;
          const targetId = String(msg.targetPlayerId || '');
          this.kickPlayer(targetId);
          return;
        }

        if (msg.type === 'host_end_match') {
          if (!caller.isHost) return;
          this.status = 'lobby';
          this.actors.clear();
          this.broadcastLobbyUpdate();
          this.broadcastAll({ type: 'returned_to_lobby', room: this.getRoomInfo() });
          return;
        }

        if (msg.type === 'host_end_server') {
          if (!caller.isHost) return;
          void this.stop('HOST DISCONNECTED');
          return;
        }

        // Gameplay Actions (authoritative)
        if (this.status !== 'in_progress') return;

        if (msg.type === 'input') {
          this.handleActorInput(clientId, msg);
        } else if (msg.type === 'shoot') {
          this.handleActorShoot(clientId, msg);
        } else if (msg.type === 'reload') {
          this.handleActorReload(clientId);
        }
      } catch {
        // ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (!clientId) return;
      const session = this.clients.get(clientId);
      if (!session) return;

      if (session.isHost && this.status !== 'stopped') {
        // Host disconnected from local match/lobby -> terminate server cleanly
        void this.stop('HOST DISCONNECTED');
        return;
      }

      this.clients.delete(clientId);
      const actor = this.actors.get(clientId);
      if (actor) {
        this.dropActorFlags(actor);
        this.actors.delete(clientId);
      }
      this.broadcastLobbyUpdate();
    });
  }

  private applyHostSettingsUpdate(msg: Record<string, unknown>) {
    if (typeof msg.mapId === 'string') {
      this.mapSpec = getMapById(msg.mapId as MapId);
      this.mapId = this.mapSpec.id;
    }
    if (typeof msg.mode === 'string') {
      const m = getModeById(msg.mode as GameModeId);
      if (['tdm', 'dm', 'ctf', 'bomb', 'arms_race'].includes(m.id)) {
        this.mode = m.id;
      }
    }
    if (typeof msg.maxPlayers === 'number') {
      this.maxPlayers = Math.max(Math.max(2, this.clients.size), Math.min(16, Math.round(msg.maxPlayers)));
    }
    if (typeof msg.locked === 'boolean') {
      this.locked = msg.locked;
    }
    if (typeof msg.allowBots === 'boolean') {
      this.allowBots = msg.allowBots;
      this.botCount = this.allowBots ? Math.max(0, Math.min(10, Number(msg.botCount ?? (this.botCount || 2)))) : 0;
    }
    if (typeof msg.botCount === 'number' && this.allowBots) {
      this.botCount = Math.max(0, Math.min(10, Math.round(msg.botCount)));
    }
    if (typeof msg.botDifficulty === 'string' && ['Easy', 'Medium', 'Hard', 'Veteran'].includes(msg.botDifficulty)) {
      this.botDifficulty = msg.botDifficulty as BotDifficulty;
    }
    if (typeof msg.passcode === 'string') {
      const clean = msg.passcode.trim().slice(0, 32);
      if (clean.length >= 1) {
        this.visibility = 'private';
        this.passcodeHash = hashPassword(clean);
      } else {
        this.visibility = 'public';
        this.passcodeHash = null;
      }
    }
    this.broadcastLobbyUpdate();
  }

  private kickPlayer(targetId: string) {
    const target = this.clients.get(targetId);
    if (!target || target.isHost) return;
    if (target.ws.readyState === WebSocket.OPEN) {
      target.ws.send(JSON.stringify({ type: 'kicked', reason: 'You were kicked by the host.' }));
      target.ws.close(4001, 'Kicked by host');
    }
    this.clients.delete(targetId);
    const actor = this.actors.get(targetId);
    if (actor) {
      this.dropActorFlags(actor);
      this.actors.delete(targetId);
    }
    this.broadcastLobbyUpdate();
  }

  private getSpawnPoint(team: TeamId, indexHint = 0) {
    const m = this.mapSpec;
    const list =
      team === 'alpha'
        ? m.alphaSpawns
        : team === 'bravo'
        ? m.bravoSpawns
        : m.ffaSpawns;
    const pt = list[Math.abs(indexHint) % list.length] || { x: 0, y: 0, z: 0 };
    return {
      x: pt.x + (Math.random() - 0.5) * 1.4,
      y: 0,
      z: pt.z + (Math.random() - 0.5) * 1.4,
    };
  }

  private createActorSlotAmmo(initialWeaponId: string): Record<string, { mag: number; reserve: number }> {
    const w = getWeaponById(initialWeaponId);
    const p = getWeaponById('p19');
    const k = getWeaponById('karambit');
    return {
      [w.id]: { mag: w.magSize, reserve: w.reserveAmmo },
      [p.id]: { mag: p.magSize, reserve: p.reserveAmmo },
      [k.id]: { mag: k.magSize, reserve: k.reserveAmmo },
    };
  }

  private spawnClientActor(c: LanClientSession, indexHint = 0): LanActor {
    const modeSpec = getModeById(this.mode);
    let team: TeamId = c.team;
    if (!modeSpec.teamBased) {
      team = 'ffa';
    } else if (team === 'ffa') {
      team = indexHint % 2 === 0 ? 'alpha' : 'bravo';
    }
    c.team = team;

    const spawn = this.getSpawnPoint(team, indexHint);
    const weaponId = this.mode === 'arms_race' ? ARMS_RACE_LADDER[0] : c.weaponId || 'vx47';
    const w = getWeaponById(weaponId);

    const actor: LanActor = {
      id: c.id,
      leid: c.leid || undefined,
      name: c.nickname,
      team,
      isBot: false,
      x: spawn.x,
      y: 0,
      z: spawn.z,
      yaw: 0,
      pitch: 0,
      crouching: false,
      hp: 100,
      maxHp: 100,
      armor: 50,
      alive: true,
      weaponId,
      kills: 0,
      deaths: 0,
      score: 0,
      armsTier: 0,
      carryingFlag: null,
      ws: c.ws,
      joinedAt: c.joinedAt,
      lastFireAt: 0,
      magAmmo: w.magSize,
      reserveAmmo: w.reserveAmmo,
      slotAmmo: this.createActorSlotAmmo(weaponId),
      reloadingUntil: 0,
      respawnAt: 0,
      lastValidX: spawn.x,
      lastValidZ: spawn.z,
      lastInputAt: Date.now(),
      aiTargetX: spawn.x,
      aiTargetZ: spawn.z,
      aiNextDecisionAt: 0,
      interacting: false,
    };
    this.actors.set(actor.id, actor);
    return actor;
  }

  private startMatch() {
    this.actors.clear();
    this.status = 'in_progress';
    this.matchEnded = false;
    this.matchEndAt = 0;
    this.winnerText = null;
    this.alphaScore = 0;
    this.bravoScore = 0;
    this.roundNumber = 1;
    this.timeRemainingSec = this.matchDurationSec;
    this.bombState = this.initialBombState();
    this.flags = this.initialFlagsState();
    this.bombPlantProgress = 0;
    this.bombDefuseProgress = 0;
    this.bombSiteInRange = null;

    let idx = 0;
    const modeSpec = getModeById(this.mode);
    for (const c of this.clients.values()) {
      if (modeSpec.teamBased) {
        c.team = idx % 2 === 0 ? 'alpha' : 'bravo';
      } else {
        c.team = 'ffa';
      }
      this.spawnClientActor(c, idx);
      idx += 1;
    }

    if (this.allowBots && this.botCount > 0) {
      for (let i = 0; i < this.botCount; i++) {
        const botId = `bot_${i + 1}`;
        const team: TeamId = modeSpec.teamBased ? (i % 2 === 0 ? 'bravo' : 'alpha') : 'ffa';
        const spawn = this.getSpawnPoint(team, i);
        const weaponId = this.mode === 'arms_race' ? ARMS_RACE_LADDER[0] : i % 2 === 0 ? 'vx47' : 'viper9';
        const w = getWeaponById(weaponId);
        this.actors.set(botId, {
          id: botId,
          name: `Bot-${String(i + 1).padStart(2, '0')}`,
          team,
          isBot: true,
          x: spawn.x,
          y: 0,
          z: spawn.z,
          yaw: 0,
          pitch: 0,
          crouching: false,
          hp: 100,
          maxHp: 100,
          armor: 40,
          alive: true,
          weaponId,
          kills: 0,
          deaths: 0,
          score: 0,
          armsTier: 0,
          carryingFlag: null,
          joinedAt: Date.now() + i,
          lastFireAt: 0,
          magAmmo: w.magSize,
          reserveAmmo: w.reserveAmmo,
          slotAmmo: this.createActorSlotAmmo(weaponId),
          reloadingUntil: 0,
          respawnAt: 0,
          lastValidX: spawn.x,
          lastValidZ: spawn.z,
          lastInputAt: Date.now(),
          aiTargetX: spawn.x,
          aiTargetZ: spawn.z,
          aiNextDecisionAt: 0,
          interacting: false,
        });
      }
    }

    const room = this.getRoomInfo();
    for (const c of this.clients.values()) {
      const actor = this.actors.get(c.id);
      if (actor && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(
          JSON.stringify({
            type: 'match_started',
            room,
            playerId: c.id,
            spawn: { x: actor.x, y: actor.y, z: actor.z },
          })
        );
      }
    }
    this.broadcastAll({ type: 'snapshot', snapshot: this.buildSnapshot() });
  }

  private handleActorInput(clientId: string, msg: Record<string, unknown>) {
    const actor = this.actors.get(clientId);
    if (!actor || !actor.alive || this.matchEnded) return;

    const now = Date.now();
    const dt = Math.max(0.016, Math.min(0.5, (now - actor.lastInputAt) / 1000));
    actor.lastInputAt = now;

    const reqX = Number(msg.x);
    const reqY = Number(msg.y);
    const reqZ = Number(msg.z);
    const dist = Math.hypot(reqX - actor.lastValidX, reqZ - actor.lastValidZ);
    const maxAllowed = 15 * dt + 2.5;

    let nextX = reqX;
    let nextZ = reqZ;
    if (!Number.isFinite(nextX) || !Number.isFinite(nextZ) || dist > maxAllowed) {
      nextX = actor.lastValidX;
      nextZ = actor.lastValidZ;
    }

    const resolved = resolvePlayerCollisions(
      { x: nextX, y: Math.max(0, Math.min(4, Number.isFinite(reqY) ? reqY : 0)), z: nextZ },
      this.mapSpec
    );

    actor.x = resolved.x;
    actor.y = resolved.y;
    actor.z = resolved.z;
    actor.lastValidX = resolved.x;
    actor.lastValidZ = resolved.z;
    if (Number.isFinite(Number(msg.yaw))) actor.yaw = Number(msg.yaw);
    if (Number.isFinite(Number(msg.pitch))) {
      actor.pitch = Math.max(-1.5, Math.min(1.5, Number(msg.pitch)));
    }
    actor.crouching = Boolean(msg.crouching);
    actor.interacting = Boolean(msg.interacting);

    if (
      typeof msg.weaponId === 'string' &&
      this.mode !== 'arms_race' &&
      WEAPONS.some((w) => w.id === msg.weaponId) &&
      msg.weaponId !== actor.weaponId
    ) {
      actor.weaponId = msg.weaponId;
      actor.reloadingUntil = 0;
      if (!actor.slotAmmo[msg.weaponId]) {
        const w = getWeaponById(msg.weaponId);
        actor.slotAmmo[msg.weaponId] = { mag: w.magSize, reserve: w.reserveAmmo };
      }
      actor.magAmmo = actor.slotAmmo[msg.weaponId].mag;
      actor.reserveAmmo = actor.slotAmmo[msg.weaponId].reserve;
    }
  }

  private handleActorShoot(clientId: string, msg: Record<string, unknown>) {
    if (this.matchEnded) return;
    const shooter = this.actors.get(clientId);
    if (!shooter || !shooter.alive) return;

    const now = Date.now();
    if (now < shooter.reloadingUntil) return;

    const weapon = getWeaponById(shooter.weaponId);
    const minIntervalMs = (60 / weapon.fireRateRpm) * 1000 * 0.82;
    if (now - shooter.lastFireAt < minIntervalMs) return;

    if (weapon.category !== 'Melee') {
      const slot = shooter.slotAmmo[weapon.id] || { mag: shooter.magAmmo, reserve: shooter.reserveAmmo };
      if (slot.mag <= 0) return;
      slot.mag -= 1;
      shooter.slotAmmo[weapon.id] = slot;
      shooter.magAmmo = slot.mag;
    }
    shooter.lastFireAt = now;

    const yaw = Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : shooter.yaw;
    const pitch = Number.isFinite(Number(msg.pitch)) ? Number(msg.pitch) : shooter.pitch;
    const ads = Boolean(msg.ads);

    const eyeY = shooter.y + (shooter.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND);
    const origin = { x: shooter.x, y: eyeY, z: shooter.z };
    const spread = ads ? weapon.adsSpread : weapon.baseSpread;

    for (let p = 0; p < weapon.pellets; p++) {
      const dir = computeLookDirection(yaw, pitch, spread);
      const wallDist = raycastMapDistance(origin, dir, this.mapSpec, weapon.range);

      let closestTarget: LanActor | null = null;
      let closestDist = wallDist;
      let isHeadshot = false;

      for (const candidate of this.actors.values()) {
        if (candidate.id === shooter.id || !candidate.alive) continue;
        if (this.mode !== 'dm' && this.mode !== 'arms_race' && candidate.team === shooter.team) {
          continue;
        }
        const hit = raycastActorHit(
          origin,
          dir,
          { x: candidate.x, y: candidate.y, z: candidate.z },
          candidate.crouching,
          closestDist
        );
        if (hit && hit.dist < closestDist) {
          closestDist = hit.dist;
          closestTarget = candidate;
          isHeadshot = hit.headshot;
        }
      }

      if (closestTarget) {
        this.applyDamage(shooter, closestTarget, weapon.damage, isHeadshot, weapon.name);
      }
    }
  }

  private handleActorReload(clientId: string) {
    const actor = this.actors.get(clientId);
    if (!actor || !actor.alive) return;
    const w = getWeaponById(actor.weaponId);
    const slot = actor.slotAmmo[w.id] || { mag: actor.magAmmo, reserve: actor.reserveAmmo };
    if (w.category === 'Melee' || slot.mag >= w.magSize || slot.reserve <= 0) return;
    const needed = w.magSize - slot.mag;
    const take = Math.min(needed, slot.reserve);
    slot.mag += take;
    slot.reserve -= take;
    actor.slotAmmo[w.id] = slot;
    actor.magAmmo = slot.mag;
    actor.reserveAmmo = slot.reserve;
    actor.reloadingUntil = Date.now() + w.reloadTimeMs;
  }

  private dropActorFlags(actor: LanActor) {
    if (actor.carryingFlag === 'alpha') {
      this.flags.alpha = { x: actor.x, y: 0, z: actor.z, atBase: false, carrierId: null };
      actor.carryingFlag = null;
    } else if (actor.carryingFlag === 'bravo') {
      this.flags.bravo = { x: actor.x, y: 0, z: actor.z, atBase: false, carrierId: null };
      actor.carryingFlag = null;
    }
  }

  private applyDamage(
    attacker: LanActor,
    victim: LanActor,
    baseDamage: number,
    headshot: boolean,
    weaponName: string
  ) {
    let dmg = Math.round(baseDamage * (headshot ? getWeaponById(attacker.weaponId).headshotMult : 1));
    if (victim.armor > 0) {
      const absorbed = Math.min(victim.armor, Math.round(dmg * 0.45));
      victim.armor -= absorbed;
      dmg -= absorbed;
    }
    victim.hp -= Math.max(1, dmg);

    if (attacker.ws && attacker.ws.readyState === WebSocket.OPEN) {
      attacker.ws.send(
        JSON.stringify({
          type: 'hit_confirm',
          headshot,
          killed: victim.hp <= 0,
          victimId: victim.id,
        })
      );
    }
    if (victim.ws && victim.ws.readyState === WebSocket.OPEN) {
      victim.ws.send(
        JSON.stringify({
          type: 'took_damage',
          fromX: attacker.x,
          fromZ: attacker.z,
          amount: dmg,
        })
      );
    }

    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.deaths += 1;
      victim.respawnAt = Date.now() + (this.mode === 'bomb' ? 999_999 : 3500);
      this.dropActorFlags(victim);

      attacker.kills += 1;
      attacker.score += headshot ? 150 : 100;

      if (this.mode === 'tdm') {
        if (attacker.team === 'alpha') this.alphaScore += 1;
        else if (attacker.team === 'bravo') this.bravoScore += 1;
      } else if (this.mode === 'arms_race') {
        attacker.armsTier += 1;
        if (attacker.armsTier >= ARMS_RACE_LADDER.length) {
          this.endMatch(`${attacker.name} completed Arms Race!`);
        } else {
          const nextWepId = ARMS_RACE_LADDER[attacker.armsTier];
          const nw = getWeaponById(nextWepId);
          attacker.weaponId = nextWepId;
          attacker.magAmmo = nw.magSize;
          attacker.reserveAmmo = nw.reserveAmmo;
        }
      }

      const killEvent: KillFeedEntry = {
        id: randomUUID().slice(0, 8),
        killerName: attacker.name,
        killerTeam: attacker.team,
        victimName: victim.name,
        victimTeam: victim.team,
        weaponName,
        headshot,
        timestamp: Date.now(),
      };
      this.broadcastAll({ type: 'kill_feed', entry: killEvent });

      const modeSpec = getModeById(this.mode);
      if (
        this.mode === 'tdm' &&
        (this.alphaScore >= modeSpec.defaultScoreLimit || this.bravoScore >= modeSpec.defaultScoreLimit)
      ) {
        this.endMatch(this.alphaScore >= this.bravoScore ? 'Alpha Squad Victory' : 'Bravo Squad Victory');
      } else if (this.mode === 'dm' && attacker.kills >= modeSpec.defaultScoreLimit) {
        this.endMatch(`${attacker.name} Wins Deathmatch!`);
      }
    }
  }

  private endMatch(winnerText: string) {
    if (this.matchEnded) return;
    this.matchEnded = true;
    this.matchEndAt = Date.now();
    this.winnerText = winnerText;
  }

  private tickMatch() {
    if (this.status !== 'in_progress') return;
    const now = Date.now();
    const dt = Math.min(0.1, (now - this.lastTickAt) / 1000);
    this.lastTickAt = now;

    if (this.matchEnded) {
      if (now - this.matchEndAt > 7500) {
        this.matchEnded = false;
        this.winnerText = null;
        this.roundNumber += 1;
        this.timeRemainingSec = this.matchDurationSec;
        if (this.mode !== 'bomb') {
          this.alphaScore = 0;
          this.bravoScore = 0;
        }
        this.bombState = this.initialBombState();
        this.flags = this.initialFlagsState();
        for (const a of this.actors.values()) {
          const sp = this.getSpawnPoint(a.team);
          a.x = sp.x;
          a.y = 0;
          a.z = sp.z;
          a.lastValidX = sp.x;
          a.lastValidZ = sp.z;
          a.hp = a.maxHp;
          a.armor = 50;
          a.alive = true;
          a.carryingFlag = null;
          if (this.mode !== 'bomb') {
            a.kills = 0;
            a.deaths = 0;
            a.score = 0;
            a.armsTier = 0;
          }
        }
      }
      this.broadcastAll({ type: 'snapshot', snapshot: this.buildSnapshot() });
      return;
    }

    this.timeRemainingSec -= dt;
    if (this.timeRemainingSec <= 0) {
      this.timeRemainingSec = 0;
      this.endMatch(
        this.alphaScore > this.bravoScore
          ? 'Alpha Squad Victory'
          : this.bravoScore > this.alphaScore
          ? 'Bravo Squad Victory'
          : 'Draw — Time Expired'
      );
    }

    // Bomb Defusal timer & site interactions
    if (this.mode === 'bomb') {
      if (this.bombState.planted) {
        this.bombState.fuseRemainingSec -= dt;
        if (this.bombState.fuseRemainingSec <= 0) {
          this.alphaScore += 1;
          this.endMatch('Bomb Detonated — Alpha Squad Wins Round!');
        }
      }

      let alphaAlive = 0;
      let bravoAlive = 0;
      let someonePlanting = false;
      let someoneDefusing = false;
      for (const a of this.actors.values()) {
        if (!a.alive) continue;
        if (a.team === 'alpha') alphaAlive += 1;
        if (a.team === 'bravo') bravoAlive += 1;
        if (!a.isBot && a.interacting) {
          if (a.team === 'alpha' && !this.bombState.planted) {
            const dA = Math.hypot(a.x - this.mapSpec.bombSiteA.x, a.z - this.mapSpec.bombSiteA.z);
            const dB = Math.hypot(a.x - this.mapSpec.bombSiteB.x, a.z - this.mapSpec.bombSiteB.z);
            if (dA < 4.5 || dB < 4.5) {
              someonePlanting = true;
              this.bombSiteInRange = dA <= dB ? 'A' : 'B';
              this.bombPlantProgress += dt;
              if (this.bombPlantProgress >= 2.2) {
                const sitePos = this.bombSiteInRange === 'A' ? this.mapSpec.bombSiteA : this.mapSpec.bombSiteB;
                this.bombState = {
                  planted: true,
                  site: this.bombSiteInRange,
                  x: sitePos.x,
                  y: 0,
                  z: sitePos.z,
                  fuseRemainingSec: 35,
                  defusingBy: null,
                };
                this.bombPlantProgress = 0;
              }
            }
          } else if (a.team === 'bravo' && this.bombState.planted) {
            const d = Math.hypot(a.x - this.bombState.x, a.z - this.bombState.z);
            if (d < 4.5) {
              someoneDefusing = true;
              this.bombState.defusingBy = a.id;
              this.bombDefuseProgress += dt;
              if (this.bombDefuseProgress >= 2.8) {
                this.bravoScore += 1;
                this.bombDefuseProgress = 0;
                this.endMatch('Bomb Defused — Bravo Squad Wins Round!');
              }
            }
          }
        }
      }
      if (!someonePlanting) this.bombPlantProgress = 0;
      if (!someoneDefusing) {
        this.bombDefuseProgress = 0;
        this.bombState.defusingBy = null;
      }
      if (!this.matchEnded && this.actors.size >= 2) {
        if (bravoAlive === 0 && alphaAlive > 0) {
          this.alphaScore += 1;
          this.endMatch('Alpha Eliminated Bravo Squad!');
        } else if (alphaAlive === 0 && !this.bombState.planted && bravoAlive > 0) {
          this.bravoScore += 1;
          this.endMatch('Bravo Eliminated Alpha Squad!');
        }
      }
    }

    // Respawns, Bots & CTF
    for (const actor of this.actors.values()) {
      if (!actor.alive && now >= actor.respawnAt) {
        const sp = this.getSpawnPoint(actor.team);
        actor.x = sp.x;
        actor.y = 0;
        actor.z = sp.z;
        actor.lastValidX = sp.x;
        actor.lastValidZ = sp.z;
        actor.hp = actor.maxHp;
        actor.armor = 40;
        actor.alive = true;
        const w = getWeaponById(actor.weaponId);
        actor.magAmmo = w.magSize;
        actor.reserveAmmo = w.reserveAmmo;
        actor.slotAmmo[w.id] = { mag: w.magSize, reserve: w.reserveAmmo };
      }

      if (actor.isBot && actor.alive) {
        this.stepBot(actor, dt, now);
      }

      if (this.mode === 'ctf' && actor.alive && !actor.isBot) {
        if (actor.team === 'alpha') {
          const bf = this.flags.bravo;
          if (!bf.carrierId && Math.hypot(actor.x - bf.x, actor.z - bf.z) < 2.2) {
            bf.carrierId = actor.id;
            bf.atBase = false;
            actor.carryingFlag = 'bravo';
          }
          if (
            actor.carryingFlag === 'bravo' &&
            this.flags.alpha.atBase &&
            Math.hypot(actor.x - this.mapSpec.flagAlpha.x, actor.z - this.mapSpec.flagAlpha.z) < 2.4
          ) {
            this.alphaScore += 1;
            actor.score += 300;
            actor.carryingFlag = null;
            this.flags.bravo = {
              x: this.mapSpec.flagBravo.x,
              y: 0,
              z: this.mapSpec.flagBravo.z,
              atBase: true,
              carrierId: null,
            };
            if (this.alphaScore >= 5) this.endMatch('Alpha Squad Captured 5 Flags!');
          }
        } else if (actor.team === 'bravo') {
          const af = this.flags.alpha;
          if (!af.carrierId && Math.hypot(actor.x - af.x, actor.z - af.z) < 2.2) {
            af.carrierId = actor.id;
            af.atBase = false;
            actor.carryingFlag = 'alpha';
          }
          if (
            actor.carryingFlag === 'alpha' &&
            this.flags.bravo.atBase &&
            Math.hypot(actor.x - this.mapSpec.flagBravo.x, actor.z - this.mapSpec.flagBravo.z) < 2.4
          ) {
            this.bravoScore += 1;
            actor.score += 300;
            actor.carryingFlag = null;
            this.flags.alpha = {
              x: this.mapSpec.flagAlpha.x,
              y: 0,
              z: this.mapSpec.flagAlpha.z,
              atBase: true,
              carrierId: null,
            };
            if (this.bravoScore >= 5) this.endMatch('Bravo Squad Captured 5 Flags!');
          }
        }
      }
    }

    if (this.flags.alpha.carrierId) {
      const c = this.actors.get(this.flags.alpha.carrierId);
      if (c) {
        this.flags.alpha.x = c.x;
        this.flags.alpha.z = c.z;
      }
    }
    if (this.flags.bravo.carrierId) {
      const c = this.actors.get(this.flags.bravo.carrierId);
      if (c) {
        this.flags.bravo.x = c.x;
        this.flags.bravo.z = c.z;
      }
    }

    this.broadcastAll({ type: 'snapshot', snapshot: this.buildSnapshot() });
  }

  private stepBot(bot: LanActor, dt: number, now: number) {
    let nearestEnemy: LanActor | null = null;
    let nearestDist = 999;

    for (const other of this.actors.values()) {
      if (other.id === bot.id || !other.alive) continue;
      if (this.mode !== 'dm' && this.mode !== 'arms_race' && other.team === bot.team) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = other;
      }
    }

    const eyeBot = { x: bot.x, y: PLAYER_HEIGHT_STAND - 0.2, z: bot.z };
    const seesEnemy =
      nearestEnemy &&
      nearestDist < 52 &&
      hasLineOfSight(eyeBot, { x: nearestEnemy.x, y: PLAYER_HEIGHT_STAND - 0.3, z: nearestEnemy.z }, this.mapSpec);

    if (seesEnemy && nearestEnemy) {
      const dx = nearestEnemy.x - bot.x;
      const dz = nearestEnemy.z - bot.z;
      bot.yaw = Math.atan2(-dx, -dz);
      bot.pitch = 0;

      const fireCooldown =
        this.botDifficulty === 'Veteran'
          ? 380
          : this.botDifficulty === 'Hard'
          ? 550
          : this.botDifficulty === 'Medium'
          ? 850
          : 1200;

      if (now - bot.lastFireAt > fireCooldown) {
        bot.lastFireAt = now;
        const accuracy =
          this.botDifficulty === 'Veteran'
            ? 0.52
            : this.botDifficulty === 'Hard'
            ? 0.36
            : this.botDifficulty === 'Medium'
            ? 0.24
            : 0.14;
        if (Math.random() < accuracy) {
          const weapon = getWeaponById(bot.weaponId);
          this.applyDamage(bot, nearestEnemy, weapon.damage * 0.7, Math.random() < 0.15, weapon.name);
        }
      }
    } else {
      if (now > bot.aiNextDecisionAt || Math.hypot(bot.aiTargetX - bot.x, bot.aiTargetZ - bot.z) < 2) {
        bot.aiNextDecisionAt = now + 2200 + Math.random() * 2000;
        const bound = this.mapSpec.sizeHalf - 6;
        bot.aiTargetX = nearestEnemy ? nearestEnemy.x * 0.6 + (Math.random() - 0.5) * 16 : (Math.random() - 0.5) * bound;
        bot.aiTargetZ = nearestEnemy ? nearestEnemy.z * 0.6 + (Math.random() - 0.5) * 16 : (Math.random() - 0.5) * bound;
      }
      const dx = bot.aiTargetX - bot.x;
      const dz = bot.aiTargetZ - bot.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.5) {
        bot.yaw = Math.atan2(-dx, -dz);
        const speed = 3.9;
        const res = resolvePlayerCollisions(
          { x: bot.x + (dx / d) * speed * dt, y: 0, z: bot.z + (dz / d) * speed * dt },
          this.mapSpec
        );
        bot.x = res.x;
        bot.z = res.z;
      }
    }
  }

  private buildSnapshot(): MatchSnapshot {
    const players: NetPlayerState[] = [];
    for (const a of this.actors.values()) {
      players.push({
        id: a.id,
        leid: a.leid,
        name: a.name,
        team: a.team,
        isBot: a.isBot,
        x: Number(a.x.toFixed(2)),
        y: Number(a.y.toFixed(2)),
        z: Number(a.z.toFixed(2)),
        yaw: Number(a.yaw.toFixed(3)),
        pitch: Number(a.pitch.toFixed(3)),
        crouching: a.crouching,
        hp: a.hp,
        maxHp: a.maxHp,
        armor: a.armor,
        alive: a.alive,
        weaponId: a.weaponId,
        kills: a.kills,
        deaths: a.deaths,
        score: a.score,
        armsTier: a.armsTier,
        carryingFlag: a.carryingFlag,
      });
    }
    return {
      serverId: this.serverId,
      mode: this.mode,
      mapId: this.mapId,
      timeRemainingSec: Math.max(0, Math.ceil(this.timeRemainingSec)),
      alphaScore: this.alphaScore,
      bravoScore: this.bravoScore,
      roundNumber: this.roundNumber,
      waveNumber: 1,
      bombState: this.bombState,
      flags: this.flags,
      players,
      matchEnded: this.matchEnded,
      winnerText: this.winnerText,
      ownerDisplay: this.hostNickname,
      ownerLeid: null,
    };
  }

  private broadcastLobbyUpdate() {
    this.broadcastAll({ type: 'lobby_update', room: this.getRoomInfo() });
  }

  private broadcastAll(payload: unknown) {
    const msg = JSON.stringify(payload);
    for (const c of this.clients.values()) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(msg);
      }
    }
  }

  public async stop(reason = 'HOST DISCONNECTED') {
    if (this.status === 'stopped') return;
    this.status = 'stopped';

    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }

    const closePayload = JSON.stringify({ type: 'host_disconnected', reason });
    for (const c of this.clients.values()) {
      try {
        if (c.ws.readyState === WebSocket.OPEN) {
          c.ws.send(closePayload);
        }
        c.ws.close(1000, reason);
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    this.actors.clear();

    if (this.udpSocket) {
      try {
        this.udpSocket.close();
      } catch {
        // ignore
      }
      this.udpSocket = null;
    }

    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
    }

    if (this.httpServer) {
      await new Promise<void>((resolve) => {
        this.httpServer!.close(() => resolve());
      });
      this.httpServer = null;
    }
  }
}
