import { randomUUID } from 'node:crypto';
import os from 'node:os';
import type { WebSocket } from 'ws';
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
import { ARMS_RACE_LADDER, WEAPONS, getWeaponById } from '../../shared/weapons.ts';
import type {
  AccountProfile,
  BotDifficulty,
  GameModeId,
  KillFeedEntry,
  MapId,
  MapSpec,
  MatchSnapshot,
  MultiplayerServerInfo,
  NetPlayerState,
  RegionId,
  TeamId,
} from '../../shared/types.ts';
import { recordAuthoritativeMatchResult } from '../accounts/service.ts';
import { hashPassword, verifyPassword } from '../auth/password.ts';

interface ServerActor extends NetPlayerState {
  ws?: WebSocket;
  accountId?: number;
  joinedAt: number;
  lastFireAt: number;
  magAmmo: number;
  reserveAmmo: number;
  reloadingUntil: number;
  respawnAt: number;
  lastValidX: number;
  lastValidZ: number;
  lastInputAt: number;
  aiTargetX: number;
  aiTargetZ: number;
  aiNextDecisionAt: number;
  plantingProgress: number;
  defusingProgress: number;
}

export interface ManagedServer {
  id: string;
  name: string;
  region: RegionId;
  ownerLeid: string | null;
  ownerDisplay: string;
  visibility: 'public' | 'private';
  passcodeHash: string | null;
  allowInviteBypass: boolean;
  mapId: MapId;
  mapSpec: MapSpec;
  mode: GameModeId;
  maxPlayers: number;
  botCount: number;
  botDifficulty: BotDifficulty;
  matchDurationSec: number;
  weaponRestriction: MultiplayerServerInfo['weaponRestriction'];
  isLocalLan: boolean;
  persistentDedicated: boolean;
  createdAt: number;
  lastHeartbeat: number;
  emptySince: number | null;
  timeRemainingSec: number;
  alphaScore: number;
  bravoScore: number;
  roundNumber: number;
  waveNumber: number;
  matchEnded: boolean;
  matchEndAt: number;
  winnerText: string | null;
  bombState: MatchSnapshot['bombState'];
  flags: MatchSnapshot['flags'];
  actors: Map<string, ServerActor>;
  invitedLeids: Set<string>;
}

export interface ConnectedPresence {
  ws: WebSocket;
  account: AccountProfile | null;
  displayName: string;
  clientId: string;
  serverId: string | null;
  region: RegionId;
  deviceType: string;
  lastHeartbeat: number;
}

const servers = new Map<string, ManagedServer>();
const presences = new Map<WebSocket, ConnectedPresence>();

export function registerPresence(ws: WebSocket, clientId: string, region: RegionId) {
  presences.set(ws, {
    ws,
    account: null,
    displayName: 'Guest',
    clientId,
    serverId: null,
    region,
    deviceType: 'LAPTOP',
    lastHeartbeat: Date.now(),
  });
}

export function authenticatePresence(
  ws: WebSocket,
  account: AccountProfile | null,
  deviceType?: string
) {
  const p = presences.get(ws);
  if (!p) return;
  p.account = account;
  if (deviceType) p.deviceType = deviceType;
  if (account) {
    p.displayName = account.displayName;
    p.region = account.region;
  }
}

export function unregisterPresence(ws: WebSocket) {
  const p = presences.get(ws);
  if (p?.serverId) {
    leaveServer(p.serverId, p.clientId);
  }
  presences.delete(ws);
}

export function getPresenceBySocket(ws: WebSocket): ConnectedPresence | undefined {
  return presences.get(ws);
}

export function getOnlineStatusForAccount(accountId: number): {
  online: boolean;
  serverId: string | null;
  serverName: string | null;
} {
  for (const p of presences.values()) {
    if (p.account?.id === accountId) {
      const srv = p.serverId ? servers.get(p.serverId) : undefined;
      return {
        online: true,
        serverId: p.serverId,
        serverName: srv ? srv.name : null,
      };
    }
  }
  return { online: false, serverId: null, serverName: null };
}

export function pushEventToAccount(accountId: number, payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const p of presences.values()) {
    if (p.account?.id === accountId && p.ws.readyState === 1) {
      p.ws.send(msg);
    }
  }
}

export function getLocalLanAddresses(): string[] {
  const ifaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        ips.push(entry.address);
      }
    }
  }
  return ips.length > 0 ? ips : ['127.0.0.1'];
}

export function toPublicServerInfo(s: ManagedServer): MultiplayerServerInfo {
  let humanCount = 0;
  for (const a of s.actors.values()) {
    if (!a.isBot) humanCount += 1;
  }
  const lanIps = getLocalLanAddresses();
  return {
    id: s.id,
    name: s.name,
    region: s.region,
    ownerLeid: s.ownerLeid,
    ownerDisplay: s.ownerDisplay,
    visibility: s.visibility,
    hasPasscode: Boolean(s.passcodeHash),
    allowInviteBypass: s.allowInviteBypass,
    mapId: s.mapId,
    mode: s.mode,
    maxPlayers: s.maxPlayers,
    playerCount: humanCount,
    botCount: s.botCount,
    botDifficulty: s.botDifficulty,
    matchDurationSec: s.matchDurationSec,
    weaponRestriction: s.weaponRestriction,
    status: humanCount > 0 ? 'in_progress' : 'waiting',
    isLocalLan: s.isLocalLan,
    lanAddress: s.isLocalLan ? `${lanIps[0]}:${process.env.PORT || 3000}` : undefined,
    createdAt: s.createdAt,
  };
}

export function listActiveServers(filters?: {
  region?: string;
  search?: string;
  localOnly?: boolean;
}): MultiplayerServerInfo[] {
  const out: MultiplayerServerInfo[] = [];
  for (const s of servers.values()) {
    if (filters?.localOnly && !s.isLocalLan) continue;
    if (!filters?.localOnly && s.isLocalLan) continue;
    if (filters?.region && filters.region !== 'All' && s.region !== filters.region) continue;
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      if (
        !s.name.toLowerCase().includes(q) &&
        !s.ownerDisplay.toLowerCase().includes(q) &&
        !s.mapSpec.name.toLowerCase().includes(q)
      ) {
        continue;
      }
    }
    out.push(toPublicServerInfo(s));
  }
  return out;
}

export function getServerById(id: string): ManagedServer | undefined {
  return servers.get(id);
}

export function heartbeatServer(id: string): boolean {
  const srv = servers.get(id);
  if (!srv) return false;
  srv.lastHeartbeat = Date.now();
  return true;
}

export function createManagedServer(params: {
  name: string;
  region: RegionId;
  ownerAccount: AccountProfile | null;
  visibility: 'public' | 'private';
  passcode?: string;
  allowInviteBypass?: boolean;
  mapId: MapId;
  mode: GameModeId;
  maxPlayers: number;
  botCount: number;
  botDifficulty: BotDifficulty;
  matchDurationSec: number;
  weaponRestriction: MultiplayerServerInfo['weaponRestriction'];
  isLocalLan: boolean;
  persistentDedicated?: boolean;
}): ManagedServer {
  const id = `srv_${randomUUID().slice(0, 8)}`;
  const mapSpec = getMapById(params.mapId);
  const modeSpec = getModeById(params.mode);
  const duration = Math.max(60, Math.min(1200, params.matchDurationSec || modeSpec.defaultDurationSec));
  const passcodeHash =
    params.visibility === 'private' && params.passcode
      ? hashPassword(params.passcode)
      : null;

  const srv: ManagedServer = {
    id,
    name: params.name.trim().slice(0, 36) || 'Tactical Strike Room',
    region: params.region,
    ownerLeid: params.ownerAccount ? params.ownerAccount.leid : null,
    ownerDisplay: params.ownerAccount ? params.ownerAccount.displayName : 'Local Host',
    visibility: params.visibility,
    passcodeHash,
    allowInviteBypass: Boolean(params.allowInviteBypass),
    mapId: mapSpec.id,
    mapSpec,
    mode: modeSpec.id,
    maxPlayers: Math.max(2, Math.min(16, params.maxPlayers || 10)),
    botCount: Math.max(0, Math.min(10, params.botCount || 0)),
    botDifficulty: params.botDifficulty || 'Medium',
    matchDurationSec: duration,
    weaponRestriction: params.weaponRestriction || 'all',
    isLocalLan: params.isLocalLan,
    persistentDedicated: Boolean(params.persistentDedicated),
    createdAt: Date.now(),
    lastHeartbeat: Date.now(),
    emptySince: Date.now(),
    timeRemainingSec: duration,
    alphaScore: 0,
    bravoScore: 0,
    roundNumber: 1,
    waveNumber: 1,
    matchEnded: false,
    matchEndAt: 0,
    winnerText: null,
    bombState: {
      planted: false,
      site: null,
      x: mapSpec.bombSiteA.x,
      y: 0,
      z: mapSpec.bombSiteA.z,
      fuseRemainingSec: 35,
      defusingBy: null,
    },
    flags: {
      alpha: { x: mapSpec.flagAlpha.x, y: 0, z: mapSpec.flagAlpha.z, atBase: true, carrierId: null },
      bravo: { x: mapSpec.flagBravo.x, y: 0, z: mapSpec.flagBravo.z, atBase: true, carrierId: null },
    },
    actors: new Map(),
    invitedLeids: new Set(),
  };

  spawnServerBots(srv);
  servers.set(id, srv);
  return srv;
}

function getRestrictedWeaponId(
  restriction: MultiplayerServerInfo['weaponRestriction'],
  requested?: string
): string {
  if (restriction === 'pistols_only') return 'deagle50';
  if (restriction === 'snipers_only') return 'longbow338';
  if (restriction === 'melee_only') return 'karambit';
  if (restriction === 'rifles_only') return requested === 'mk18' ? 'mk18' : 'vx47';
  return requested && WEAPONS.some((w) => w.id === requested) ? requested : 'vx47';
}

function getSpawnPoint(srv: ManagedServer, team: TeamId, indexHint = 0) {
  const m = srv.mapSpec;
  const list =
    team === 'alpha'
      ? m.alphaSpawns
      : team === 'bravo'
      ? m.bravoSpawns
      : team === 'zombie'
      ? m.zombieSpawns
      : m.ffaSpawns;
  const pt = list[Math.abs(indexHint) % list.length] || { x: 0, y: 0, z: 0 };
  return { x: pt.x + (Math.random() - 0.5) * 1.5, y: 0, z: pt.z + (Math.random() - 0.5) * 1.5 };
}

function spawnServerBots(srv: ManagedServer) {
  for (let i = 0; i < srv.botCount; i++) {
    const id = `bot_${i + 1}`;
    let team: TeamId = 'bravo';
    if (srv.mode === 'zombie') team = 'zombie';
    else if (srv.mode === 'dm' || srv.mode === 'arms_race') team = 'ffa';
    else team = i % 2 === 0 ? 'bravo' : 'alpha';

    const spawn = getSpawnPoint(srv, team, i);
    const weaponId =
      team === 'zombie'
        ? 'karambit'
        : srv.mode === 'arms_race'
        ? ARMS_RACE_LADDER[0]
        : getRestrictedWeaponId(srv.weaponRestriction, i % 2 === 0 ? 'vx47' : 'viper9');
    const weapon = getWeaponById(weaponId);
    const maxHp = team === 'zombie' ? 90 + srv.waveNumber * 20 : 100;

    srv.actors.set(id, {
      id,
      name: team === 'zombie' ? `Infected-${i + 1}` : `Bot-${String(i + 1).padStart(2, '0')}`,
      team,
      isBot: true,
      x: spawn.x,
      y: 0,
      z: spawn.z,
      yaw: 0,
      pitch: 0,
      crouching: false,
      hp: maxHp,
      maxHp,
      armor: team === 'zombie' ? 0 : 40,
      alive: true,
      weaponId,
      kills: 0,
      deaths: 0,
      score: 0,
      armsTier: 0,
      carryingFlag: null,
      joinedAt: Date.now() + i,
      lastFireAt: 0,
      magAmmo: weapon.magSize,
      reserveAmmo: weapon.reserveAmmo,
      reloadingUntil: 0,
      respawnAt: 0,
      lastValidX: spawn.x,
      lastValidZ: spawn.z,
      lastInputAt: Date.now(),
      aiTargetX: spawn.x,
      aiTargetZ: spawn.z,
      aiNextDecisionAt: 0,
      plantingProgress: 0,
      defusingProgress: 0,
    });
  }
}

export function markServerInviteForLeid(serverId: string, leid: string) {
  const srv = servers.get(serverId);
  if (srv) srv.invitedLeids.add(leid);
}

export function joinServer(params: {
  serverId: string;
  presence: ConnectedPresence;
  passcode?: string;
  weaponId?: string;
}): { ok: true; server: ManagedServer; actor: ServerActor } | { ok: false; error: string } {
  const srv = servers.get(params.serverId);
  if (!srv) return { ok: false, error: 'Server is no longer active.' };

  let humanCount = 0;
  for (const a of srv.actors.values()) {
    if (!a.isBot) humanCount += 1;
  }
  if (humanCount >= srv.maxPlayers) {
    return { ok: false, error: 'Server has reached maximum player capacity.' };
  }

  if (srv.visibility === 'private' && srv.passcodeHash) {
    const isOwner = params.presence.account?.leid && params.presence.account.leid === srv.ownerLeid;
    const hasBypass =
      srv.allowInviteBypass &&
      params.presence.account?.leid &&
      srv.invitedLeids.has(params.presence.account.leid);

    if (!isOwner && !hasBypass) {
      if (!params.passcode || !verifyPassword(params.passcode, srv.passcodeHash)) {
        return { ok: false, error: 'Incorrect server passcode.' };
      }
    }
  }

  // Leave previous server if any
  if (params.presence.serverId && params.presence.serverId !== srv.id) {
    leaveServer(params.presence.serverId, params.presence.clientId);
  }

  let alphaCount = 0;
  let bravoCount = 0;
  for (const a of srv.actors.values()) {
    if (a.team === 'alpha') alphaCount += 1;
    if (a.team === 'bravo') bravoCount += 1;
  }

  const modeSpec = getModeById(srv.mode);
  let team: TeamId = 'ffa';
  if (srv.mode === 'zombie') team = 'alpha';
  else if (modeSpec.teamBased) team = alphaCount <= bravoCount ? 'alpha' : 'bravo';

  const spawn = getSpawnPoint(srv, team, humanCount);
  const weaponId =
    srv.mode === 'arms_race'
      ? ARMS_RACE_LADDER[0]
      : getRestrictedWeaponId(srv.weaponRestriction, params.weaponId);
  const weapon = getWeaponById(weaponId);

  const actor: ServerActor = {
    id: params.presence.clientId,
    leid: params.presence.account?.leid,
    name: params.presence.account?.displayName || params.presence.displayName || 'Operator',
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
    ws: params.presence.ws,
    accountId: params.presence.account?.id,
    joinedAt: Date.now(),
    lastFireAt: 0,
    magAmmo: weapon.magSize,
    reserveAmmo: weapon.reserveAmmo,
    reloadingUntil: 0,
    respawnAt: 0,
    lastValidX: spawn.x,
    lastValidZ: spawn.z,
    lastInputAt: Date.now(),
    aiTargetX: spawn.x,
    aiTargetZ: spawn.z,
    aiNextDecisionAt: 0,
    plantingProgress: 0,
    defusingProgress: 0,
  };

  srv.actors.set(actor.id, actor);
  srv.emptySince = null;
  params.presence.serverId = srv.id;

  // If server had UNKNOWN owner and an authenticated player joined, keep UNKNOWN or leave as is—only transfer on owner leave
  return { ok: true, server: srv, actor };
}

export function leaveServer(serverId: string, clientId: string) {
  const srv = servers.get(serverId);
  if (!srv) return;
  const actor = srv.actors.get(clientId);
  if (!actor) return;

  // Drop carried flag if CTF
  if (actor.carryingFlag === 'alpha') {
    srv.flags.alpha = { x: actor.x, y: 0, z: actor.z, atBase: false, carrierId: null };
  } else if (actor.carryingFlag === 'bravo') {
    srv.flags.bravo = { x: actor.x, y: 0, z: actor.z, atBase: false, carrierId: null };
  }

  const wasOwner = actor.leid && srv.ownerLeid && actor.leid === srv.ownerLeid;
  srv.actors.delete(clientId);

  for (const p of presences.values()) {
    if (p.clientId === clientId && p.serverId === serverId) {
      p.serverId = null;
    }
  }

  let humanRemaining = 0;
  let nextOwner: ServerActor | null = null;
  for (const candidate of srv.actors.values()) {
    if (!candidate.isBot) {
      humanRemaining += 1;
      if (candidate.leid && (!nextOwner || candidate.joinedAt < nextOwner.joinedAt)) {
        nextOwner = candidate;
      }
    }
  }

  if (wasOwner) {
    if (nextOwner && nextOwner.leid) {
      srv.ownerLeid = nextOwner.leid;
      srv.ownerDisplay = nextOwner.name;
    } else {
      srv.ownerLeid = null;
      srv.ownerDisplay = 'UNKNOWN';
    }
  }

  if (humanRemaining === 0) {
    srv.emptySince = Date.now();
    if (!srv.persistentDedicated) {
      // Remove non-dedicated empty rooms quickly (kept briefly only if dedicated)
      servers.delete(serverId);
    }
  }
}

export function handlePlayerInput(
  serverId: string,
  clientId: string,
  payload: { x: number; y: number; z: number; yaw: number; pitch: number; crouching: boolean; weaponId?: string }
) {
  const srv = servers.get(serverId);
  if (!srv) return;
  const actor = srv.actors.get(clientId);
  if (!actor || !actor.alive || srv.matchEnded) return;

  const now = Date.now();
  const dt = Math.max(0.016, Math.min(0.5, (now - actor.lastInputAt) / 1000));
  actor.lastInputAt = now;

  // Anti-cheat max speed check (generous tolerance for network jitter)
  const dx = payload.x - actor.lastValidX;
  const dz = payload.z - actor.lastValidZ;
  const dist = Math.hypot(dx, dz);
  const maxAllowed = 14.5 * dt + 2.5;

  let nextX = payload.x;
  let nextZ = payload.z;
  if (!Number.isFinite(nextX) || !Number.isFinite(nextZ) || dist > maxAllowed) {
    nextX = actor.lastValidX;
    nextZ = actor.lastValidZ;
  }

  const resolved = resolvePlayerCollisions(
    { x: nextX, y: Math.max(0, Math.min(4, payload.y || 0)), z: nextZ },
    srv.mapSpec
  );

  actor.x = resolved.x;
  actor.y = resolved.y;
  actor.z = resolved.z;
  actor.lastValidX = resolved.x;
  actor.lastValidZ = resolved.z;
  actor.yaw = Number.isFinite(payload.yaw) ? payload.yaw : actor.yaw;
  actor.pitch = Number.isFinite(payload.pitch)
    ? Math.max(-1.5, Math.min(1.5, payload.pitch))
    : actor.pitch;
  actor.crouching = Boolean(payload.crouching);

  if (payload.weaponId && srv.mode !== 'arms_race') {
    const allowed = getRestrictedWeaponId(srv.weaponRestriction, payload.weaponId);
    if (allowed === payload.weaponId) {
      actor.weaponId = payload.weaponId;
    }
  }
}

export function handlePlayerShoot(
  serverId: string,
  clientId: string,
  payload: { yaw: number; pitch: number; ads: boolean }
) {
  const srv = servers.get(serverId);
  if (!srv || srv.matchEnded) return;
  const shooter = srv.actors.get(clientId);
  if (!shooter || !shooter.alive) return;

  const now = Date.now();
  if (now < shooter.reloadingUntil) return;

  const weapon = getWeaponById(shooter.weaponId);
  const minIntervalMs = (60 / weapon.fireRateRpm) * 1000 * 0.82;
  if (now - shooter.lastFireAt < minIntervalMs) return;

  if (weapon.category !== 'Melee') {
    if (shooter.magAmmo <= 0) return;
    shooter.magAmmo -= 1;
  }
  shooter.lastFireAt = now;

  const eyeY = shooter.y + (shooter.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND);
  const origin = { x: shooter.x, y: eyeY, z: shooter.z };
  const spread = payload.ads ? weapon.adsSpread : weapon.baseSpread;

  for (let p = 0; p < weapon.pellets; p++) {
    const dir = computeLookDirection(payload.yaw, payload.pitch, spread);
    const wallDist = raycastMapDistance(origin, dir, srv.mapSpec, weapon.range);

    let closestTarget: ServerActor | null = null;
    let closestDist = wallDist;
    let isHeadshot = false;

    for (const candidate of srv.actors.values()) {
      if (candidate.id === shooter.id || !candidate.alive) continue;
      if (srv.mode !== 'dm' && srv.mode !== 'arms_race' && candidate.team === shooter.team) {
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
      applyDamage(srv, shooter, closestTarget, weapon.damage, isHeadshot, weapon.name);
    }
  }
}

export function handlePlayerReload(serverId: string, clientId: string) {
  const srv = servers.get(serverId);
  if (!srv) return;
  const actor = srv.actors.get(clientId);
  if (!actor || !actor.alive) return;
  const weapon = getWeaponById(actor.weaponId);
  if (weapon.category === 'Melee' || actor.magAmmo >= weapon.magSize || actor.reserveAmmo <= 0) return;
  const needed = weapon.magSize - actor.magAmmo;
  const transfer = Math.min(needed, actor.reserveAmmo);
  actor.magAmmo += transfer;
  actor.reserveAmmo -= transfer;
  actor.reloadingUntil = Date.now() + weapon.reloadTimeMs;
}

function applyDamage(
  srv: ManagedServer,
  attacker: ServerActor,
  victim: ServerActor,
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

  // Hit confirmation to attacker
  if (attacker.ws && attacker.ws.readyState === 1) {
    attacker.ws.send(
      JSON.stringify({
        type: 'hit_confirm',
        headshot,
        killed: victim.hp <= 0,
        victimId: victim.id,
      })
    );
  }

  // Damage notification to victim
  if (victim.ws && victim.ws.readyState === 1) {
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
    victim.respawnAt = Date.now() + (srv.mode === 'bomb' ? 999_999 : 3500);

    // Drop CTF flag on death
    if (victim.carryingFlag === 'alpha') {
      srv.flags.alpha = { x: victim.x, y: 0, z: victim.z, atBase: false, carrierId: null };
      victim.carryingFlag = null;
    } else if (victim.carryingFlag === 'bravo') {
      srv.flags.bravo = { x: victim.x, y: 0, z: victim.z, atBase: false, carrierId: null };
      victim.carryingFlag = null;
    }

    attacker.kills += 1;
    attacker.score += headshot ? 150 : 100;

    if (srv.mode === 'tdm' || srv.mode === 'bot_match') {
      if (attacker.team === 'alpha') srv.alphaScore += 1;
      else if (attacker.team === 'bravo') srv.bravoScore += 1;
    } else if (srv.mode === 'arms_race') {
      attacker.armsTier += 1;
      if (attacker.armsTier >= ARMS_RACE_LADDER.length) {
        endMatch(srv, `${attacker.name} completed Arms Race!`);
      } else {
        const nextWepId = ARMS_RACE_LADDER[attacker.armsTier];
        const nextWep = getWeaponById(nextWepId);
        attacker.weaponId = nextWepId;
        attacker.magAmmo = nextWep.magSize;
        attacker.reserveAmmo = nextWep.reserveAmmo;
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
    broadcastToServer(srv, { type: 'kill_feed', entry: killEvent });

    const modeSpec = getModeById(srv.mode);
    if (
      (srv.mode === 'tdm' || srv.mode === 'bot_match') &&
      (srv.alphaScore >= modeSpec.defaultScoreLimit || srv.bravoScore >= modeSpec.defaultScoreLimit)
    ) {
      endMatch(
        srv,
        srv.alphaScore >= srv.bravoScore ? 'Alpha Squad Victory' : 'Bravo Squad Victory'
      );
    } else if (srv.mode === 'dm' && attacker.kills >= modeSpec.defaultScoreLimit) {
      endMatch(srv, `${attacker.name} Wins Deathmatch!`);
    }
  }
}

function endMatch(srv: ManagedServer, winnerText: string) {
  if (srv.matchEnded) return;
  srv.matchEnded = true;
  srv.matchEndAt = Date.now();
  srv.winnerText = winnerText;

  const alphaWon = srv.alphaScore >= srv.bravoScore;
  for (const actor of srv.actors.values()) {
    if (!actor.isBot && actor.accountId) {
      const won =
        srv.mode === 'dm' || srv.mode === 'arms_race'
          ? winnerText.includes(actor.name)
          : actor.team === 'alpha'
          ? alphaWon
          : !alphaWon;
      const xpEarned = Math.max(25, actor.kills * 35 + (won ? 120 : 40));
      void recordAuthoritativeMatchResult({
        accountId: actor.accountId,
        mode: getModeById(srv.mode).name,
        mapId: srv.mapId,
        kills: actor.kills,
        deaths: actor.deaths,
        won,
        xpEarned,
      });
    }
  }
}

function broadcastToServer(srv: ManagedServer, payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const actor of srv.actors.values()) {
    if (!actor.isBot && actor.ws && actor.ws.readyState === 1) {
      actor.ws.send(msg);
    }
  }
}

function buildSnapshot(srv: ManagedServer): MatchSnapshot {
  const players: NetPlayerState[] = [];
  for (const a of srv.actors.values()) {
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
    serverId: srv.id,
    mode: srv.mode,
    mapId: srv.mapId,
    timeRemainingSec: Math.max(0, Math.ceil(srv.timeRemainingSec)),
    alphaScore: srv.alphaScore,
    bravoScore: srv.bravoScore,
    roundNumber: srv.roundNumber,
    waveNumber: srv.waveNumber,
    bombState: srv.bombState,
    flags: srv.flags,
    players,
    matchEnded: srv.matchEnded,
    winnerText: srv.winnerText,
    ownerDisplay: srv.ownerDisplay,
    ownerLeid: srv.ownerLeid,
  };
}

let lastTickAt = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTickAt) / 1000);
  lastTickAt = now;

  for (const [serverId, srv] of servers.entries()) {
    // Cleanup stale empty persistent rooms or expired heartbeats after 90 seconds
    if (
      (srv.emptySince && now - srv.emptySince > 90_000) ||
      now - srv.lastHeartbeat > 180_000
    ) {
      servers.delete(serverId);
      continue;
    }
    let hasHuman = false;
    for (const a of srv.actors.values()) {
      if (!a.isBot) {
        hasHuman = true;
        break;
      }
    }
    if (hasHuman) {
      srv.lastHeartbeat = now;
    }

    if (srv.matchEnded) {
      // Restart round after 8 seconds
      if (now - srv.matchEndAt > 8000) {
        srv.matchEnded = false;
        srv.winnerText = null;
        srv.timeRemainingSec = srv.matchDurationSec;
        srv.alphaScore = 0;
        srv.bravoScore = 0;
        srv.waveNumber = 1;
        for (const a of srv.actors.values()) {
          const sp = getSpawnPoint(srv, a.team);
          a.x = sp.x;
          a.z = sp.z;
          a.lastValidX = sp.x;
          a.lastValidZ = sp.z;
          a.hp = a.maxHp;
          a.armor = a.team === 'zombie' ? 0 : 50;
          a.alive = true;
          a.kills = 0;
          a.deaths = 0;
          a.score = 0;
          a.armsTier = 0;
          a.carryingFlag = null;
        }
      }
      broadcastToServer(srv, { type: 'snapshot', snapshot: buildSnapshot(srv) });
      continue;
    }

    srv.timeRemainingSec -= dt;
    if (srv.timeRemainingSec <= 0) {
      srv.timeRemainingSec = 0;
      endMatch(
        srv,
        srv.alphaScore > srv.bravoScore
          ? 'Alpha Squad Victory'
          : srv.bravoScore > srv.alphaScore
          ? 'Bravo Squad Victory'
          : 'Draw — Time Expired'
      );
    }

    // Respawns + AI Bots
    for (const actor of srv.actors.values()) {
      if (!actor.alive && now >= actor.respawnAt) {
        const sp = getSpawnPoint(srv, actor.team);
        actor.x = sp.x;
        actor.y = 0;
        actor.z = sp.z;
        actor.lastValidX = sp.x;
        actor.lastValidZ = sp.z;
        actor.hp = actor.maxHp;
        actor.armor = actor.team === 'zombie' ? 0 : 40;
        actor.alive = true;
        const w = getWeaponById(actor.weaponId);
        actor.magAmmo = w.magSize;
        actor.reserveAmmo = w.reserveAmmo;
      }

      if (actor.isBot && actor.alive) {
        stepServerBot(srv, actor, dt, now);
      }

      // CTF Flag pickups & captures
      if (srv.mode === 'ctf' && actor.alive && !actor.isBot) {
        if (actor.team === 'alpha') {
          const bf = srv.flags.bravo;
          if (!bf.carrierId && Math.hypot(actor.x - bf.x, actor.z - bf.z) < 2.2) {
            bf.carrierId = actor.id;
            bf.atBase = false;
            actor.carryingFlag = 'bravo';
          }
          if (
            actor.carryingFlag === 'bravo' &&
            srv.flags.alpha.atBase &&
            Math.hypot(actor.x - srv.mapSpec.flagAlpha.x, actor.z - srv.mapSpec.flagAlpha.z) < 2.4
          ) {
            srv.alphaScore += 1;
            actor.score += 300;
            actor.carryingFlag = null;
            srv.flags.bravo = {
              x: srv.mapSpec.flagBravo.x,
              y: 0,
              z: srv.mapSpec.flagBravo.z,
              atBase: true,
              carrierId: null,
            };
            if (srv.alphaScore >= 5) endMatch(srv, 'Alpha Squad Captured 5 Flags!');
          }
        } else if (actor.team === 'bravo') {
          const af = srv.flags.alpha;
          if (!af.carrierId && Math.hypot(actor.x - af.x, actor.z - af.z) < 2.2) {
            af.carrierId = actor.id;
            af.atBase = false;
            actor.carryingFlag = 'alpha';
          }
          if (
            actor.carryingFlag === 'alpha' &&
            srv.flags.bravo.atBase &&
            Math.hypot(actor.x - srv.mapSpec.flagBravo.x, actor.z - srv.mapSpec.flagBravo.z) < 2.4
          ) {
            srv.bravoScore += 1;
            actor.score += 300;
            actor.carryingFlag = null;
            srv.flags.alpha = {
              x: srv.mapSpec.flagAlpha.x,
              y: 0,
              z: srv.mapSpec.flagAlpha.z,
              atBase: true,
              carrierId: null,
            };
            if (srv.bravoScore >= 5) endMatch(srv, 'Bravo Squad Captured 5 Flags!');
          }
        }
      }
    }

    // Update carried flag positions
    if (srv.flags.alpha.carrierId) {
      const c = srv.actors.get(srv.flags.alpha.carrierId);
      if (c) {
        srv.flags.alpha.x = c.x;
        srv.flags.alpha.z = c.z;
      }
    }
    if (srv.flags.bravo.carrierId) {
      const c = srv.actors.get(srv.flags.bravo.carrierId);
      if (c) {
        srv.flags.bravo.x = c.x;
        srv.flags.bravo.z = c.z;
      }
    }

    broadcastToServer(srv, { type: 'snapshot', snapshot: buildSnapshot(srv) });
  }
}, 50);

function stepServerBot(srv: ManagedServer, bot: ServerActor, dt: number, now: number) {
  let nearestEnemy: ServerActor | null = null;
  let nearestDist = 999;

  for (const other of srv.actors.values()) {
    if (other.id === bot.id || !other.alive) continue;
    if (srv.mode !== 'dm' && srv.mode !== 'arms_race' && other.team === bot.team) continue;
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
    hasLineOfSight(eyeBot, { x: nearestEnemy.x, y: PLAYER_HEIGHT_STAND - 0.3, z: nearestEnemy.z }, srv.mapSpec);

  if (seesEnemy && nearestEnemy) {
    const dx = nearestEnemy.x - bot.x;
    const dz = nearestEnemy.z - bot.z;
    bot.yaw = Math.atan2(-dx, -dz);
    bot.pitch = 0;

    const fireCooldown =
      srv.botDifficulty === 'Veteran'
        ? 380
        : srv.botDifficulty === 'Hard'
        ? 550
        : srv.botDifficulty === 'Medium'
        ? 850
        : 1200;

    if (bot.team === 'zombie') {
      const step = 5.4 * dt;
      if (nearestDist > 1.8) {
        const res = resolvePlayerCollisions(
          { x: bot.x + (dx / nearestDist) * step, y: 0, z: bot.z + (dz / nearestDist) * step },
          srv.mapSpec
        );
        bot.x = res.x;
        bot.z = res.z;
      } else if (now - bot.lastFireAt > 900) {
        bot.lastFireAt = now;
        applyDamage(srv, bot, nearestEnemy, 22, false, 'Infected Claw');
      }
      return;
    }

    if (now - bot.lastFireAt > fireCooldown) {
      bot.lastFireAt = now;
      const accuracy =
        srv.botDifficulty === 'Veteran'
          ? 0.52
          : srv.botDifficulty === 'Hard'
          ? 0.36
          : srv.botDifficulty === 'Medium'
          ? 0.24
          : 0.14;
      if (Math.random() < accuracy) {
        const weapon = getWeaponById(bot.weaponId);
        applyDamage(srv, bot, nearestEnemy, weapon.damage * 0.7, Math.random() < 0.15, weapon.name);
      }
    }
  } else {
    if (now > bot.aiNextDecisionAt || Math.hypot(bot.aiTargetX - bot.x, bot.aiTargetZ - bot.z) < 2) {
      bot.aiNextDecisionAt = now + 2200 + Math.random() * 2000;
      const bound = srv.mapSpec.sizeHalf - 6;
      bot.aiTargetX = nearestEnemy ? nearestEnemy.x * 0.6 + (Math.random() - 0.5) * 16 : (Math.random() - 0.5) * bound;
      bot.aiTargetZ = nearestEnemy ? nearestEnemy.z * 0.6 + (Math.random() - 0.5) * 16 : (Math.random() - 0.5) * bound;
    }
    const dx = bot.aiTargetX - bot.x;
    const dz = bot.aiTargetZ - bot.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.5) {
      bot.yaw = Math.atan2(-dx, -dz);
      const speed = bot.team === 'zombie' ? 4.8 : 3.9;
      const res = resolvePlayerCollisions(
        { x: bot.x + (dx / d) * speed * dt, y: 0, z: bot.z + (dz / d) * speed * dt },
        srv.mapSpec
      );
      bot.x = res.x;
      bot.z = res.z;
    }
  }
}
