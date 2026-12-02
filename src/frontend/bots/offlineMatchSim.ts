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
import { ARMS_RACE_LADDER, getWeaponById } from '../../shared/weapons.ts';
import type {
  BotDifficulty,
  GameModeId,
  KillFeedEntry,
  MapId,
  MapSpec,
  MatchSnapshot,
  NetPlayerState,
  TeamId,
} from '../../shared/types.ts';

export interface OfflineMatchConfig {
  mode: GameModeId;
  mapId: MapId;
  botCount: number;
  botDifficulty: BotDifficulty;
  durationSec: number;
  scoreLimit: number;
  playerName: string;
  primaryWeaponId: string;
  secondaryWeaponId: string;
  meleeWeaponId: string;
}

interface SimActor extends NetPlayerState {
  respawnAt: number;
  lastFireAt: number;
  aiTargetX: number;
  aiTargetZ: number;
  aiNextDecisionAt: number;
}

export class OfflineMatchSimulation {
  public config: OfflineMatchConfig;
  public mapSpec: MapSpec;
  public actors: Map<string, SimActor> = new Map();
  public playerId = 'local_player';
  public timeRemainingSec: number;
  public alphaScore = 0;
  public bravoScore = 0;
  public roundNumber = 1;
  public waveNumber = 1;
  public matchEnded = false;
  public winnerText: string | null = null;
  public playerHeadshots = 0;
  public playerShots = 0;
  public playerHits = 0;
  public bombPlantProgress = 0;
  public bombDefuseProgress = 0;
  public bombState: MatchSnapshot['bombState'];
  public flags: MatchSnapshot['flags'];
  private waveCooldownAt = 0;
  private onKillFeed: (entry: KillFeedEntry) => void;
  private onPlayerDamaged: (fromX: number, fromZ: number, amount: number) => void;
  private onHitConfirm: (headshot: boolean, killed: boolean) => void;
  private onExplosion: (x: number, y: number, z: number) => void;
  private onActorFire?: (
    shooterX: number,
    shooterY: number,
    shooterZ: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    weaponId: string
  ) => void;

  constructor(
    config: OfflineMatchConfig,
    callbacks: {
      onKillFeed: (entry: KillFeedEntry) => void;
      onPlayerDamaged: (fromX: number, fromZ: number, amount: number) => void;
      onHitConfirm: (headshot: boolean, killed: boolean) => void;
      onExplosion: (x: number, y: number, z: number) => void;
      onActorFire?: (
        shooterX: number,
        shooterY: number,
        shooterZ: number,
        targetX: number,
        targetY: number,
        targetZ: number,
        weaponId: string
      ) => void;
    }
  ) {
    this.config = config;
    this.mapSpec = getMapById(config.mapId);
    this.timeRemainingSec = config.durationSec;
    this.onKillFeed = callbacks.onKillFeed;
    this.onPlayerDamaged = callbacks.onPlayerDamaged;
    this.onHitConfirm = callbacks.onHitConfirm;
    this.onExplosion = callbacks.onExplosion;
    this.onActorFire = callbacks.onActorFire;

    this.bombState = {
      planted: false,
      site: null,
      x: this.mapSpec.bombSiteA.x,
      y: 0,
      z: this.mapSpec.bombSiteA.z,
      fuseRemainingSec: 35,
      defusingBy: null,
    };

    this.flags = {
      alpha: {
        x: this.mapSpec.flagAlpha.x,
        y: 0,
        z: this.mapSpec.flagAlpha.z,
        atBase: true,
        carrierId: null,
      },
      bravo: {
        x: this.mapSpec.flagBravo.x,
        y: 0,
        z: this.mapSpec.flagBravo.z,
        atBase: true,
        carrierId: null,
      },
    };

    this.initActors();
  }

  private getSpawn(team: TeamId, idx = 0) {
    const m = this.mapSpec;
    const pool =
      team === 'alpha'
        ? m.alphaSpawns
        : team === 'bravo'
        ? m.bravoSpawns
        : team === 'zombie'
        ? m.zombieSpawns
        : m.ffaSpawns;
    const pt = pool[Math.abs(idx) % pool.length] || { x: 0, y: 0, z: 0 };
    return { x: pt.x + (Math.random() - 0.5) * 1.4, y: 0, z: pt.z + (Math.random() - 0.5) * 1.4 };
  }

  private initActors() {
    const modeSpec = getModeById(this.config.mode);
    const playerTeam: TeamId =
      this.config.mode === 'dm' || this.config.mode === 'arms_race' ? 'ffa' : 'alpha';
    const pSpawn = this.getSpawn(playerTeam, 0);
    const startWeapon =
      this.config.mode === 'arms_race' ? ARMS_RACE_LADDER[0] : this.config.primaryWeaponId;

    this.actors.set(this.playerId, {
      id: this.playerId,
      name: this.config.playerName || 'Operator',
      team: playerTeam,
      isBot: false,
      x: pSpawn.x,
      y: 0,
      z: pSpawn.z,
      yaw: 0,
      pitch: 0,
      crouching: false,
      hp: 100,
      maxHp: 100,
      armor: 50,
      alive: true,
      weaponId: startWeapon,
      kills: 0,
      deaths: 0,
      score: 0,
      armsTier: 0,
      carryingFlag: null,
      respawnAt: 0,
      lastFireAt: 0,
      aiTargetX: 0,
      aiTargetZ: 0,
      aiNextDecisionAt: 0,
    });

    this.spawnBots(this.config.botCount, modeSpec.teamBased);
  }

  private spawnBots(count: number, teamBased: boolean) {
    for (let i = 0; i < count; i++) {
      const id = `bot_${this.waveNumber}_${i + 1}`;
      let team: TeamId = 'bravo';
      if (this.config.mode === 'zombie') team = 'zombie';
      else if (!teamBased) team = 'ffa';
      else team = i % 2 === 0 ? 'bravo' : 'alpha';

      const sp = this.getSpawn(team, i + 1);
      const weaponId =
        team === 'zombie'
          ? 'karambit'
          : this.config.mode === 'arms_race'
          ? ARMS_RACE_LADDER[0]
          : i % 2 === 0
          ? 'vx47'
          : 'viper9';
      const maxHp = team === 'zombie' ? 85 + this.waveNumber * 25 : 100;

      this.actors.set(id, {
        id,
        name: team === 'zombie' ? `Infected-${i + 1}` : `Bot-${String(i + 1).padStart(2, '0')}`,
        team,
        isBot: true,
        x: sp.x,
        y: 0,
        z: sp.z,
        yaw: 0,
        pitch: 0,
        crouching: false,
        hp: maxHp,
        maxHp,
        armor: team === 'zombie' ? 0 : 35,
        alive: true,
        weaponId,
        kills: 0,
        deaths: 0,
        score: 0,
        armsTier: 0,
        carryingFlag: null,
        respawnAt: 0,
        lastFireAt: 0,
        aiTargetX: sp.x,
        aiTargetZ: sp.z,
        aiNextDecisionAt: 0,
      });
    }
  }

  public getLocalPlayer(): SimActor {
    return this.actors.get(this.playerId)!;
  }

  public syncLocalPlayerTransform(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    crouching: boolean,
    weaponId: string
  ) {
    const p = this.getLocalPlayer();
    p.x = x;
    p.y = y;
    p.z = z;
    p.yaw = yaw;
    p.pitch = pitch;
    p.crouching = crouching;
    if (this.config.mode !== 'arms_race') {
      p.weaponId = weaponId;
    }
  }

  public fireLocalShot(
    origin: { x: number; y: number; z: number },
    yaw: number,
    pitch: number,
    ads: boolean,
    weaponId: string
  ): Array<{ hitPoint: { x: number; y: number; z: number }; hitActor: boolean }> {
    const shooter = this.getLocalPlayer();
    if (!shooter.alive || this.matchEnded) return [];

    const weapon = getWeaponById(this.config.mode === 'arms_race' ? shooter.weaponId : weaponId);
    const spread = ads ? weapon.adsSpread : weapon.baseSpread;
    const results: Array<{ hitPoint: { x: number; y: number; z: number }; hitActor: boolean }> = [];
    this.playerShots += 1;

    for (let i = 0; i < weapon.pellets; i++) {
      const dir = computeLookDirection(yaw, pitch, spread);
      const wallDist = raycastMapDistance(origin, dir, this.mapSpec, weapon.range);
      let closestDist = wallDist;
      let hitTarget: SimActor | null = null;
      let headshot = false;

      for (const actor of this.actors.values()) {
        if (actor.id === shooter.id || !actor.alive) continue;
        if (this.config.mode !== 'dm' && this.config.mode !== 'arms_race' && actor.team === shooter.team) {
          continue;
        }
        const hit = raycastActorHit(
          origin,
          dir,
          { x: actor.x, y: actor.y, z: actor.z },
          actor.crouching,
          closestDist
        );
        if (hit && hit.dist < closestDist) {
          closestDist = hit.dist;
          hitTarget = actor;
          headshot = hit.headshot;
        }
      }

      results.push({
        hitPoint: {
          x: origin.x + dir.x * closestDist,
          y: origin.y + dir.y * closestDist,
          z: origin.z + dir.z * closestDist,
        },
        hitActor: Boolean(hitTarget),
      });

      if (hitTarget) {
        this.playerHits += 1;
        this.applyDamage(shooter, hitTarget, weapon.damage, headshot, weapon.name);
      }
    }

    return results;
  }

  private applyDamage(
    attacker: SimActor,
    victim: SimActor,
    baseDamage: number,
    headshot: boolean,
    weaponName: string
  ) {
    if (!victim.alive || this.matchEnded) return;
    const wep = getWeaponById(attacker.weaponId);
    let dmg = Math.round(baseDamage * (headshot ? wep.headshotMult : 1));
    if (victim.armor > 0) {
      const absorbed = Math.min(victim.armor, Math.round(dmg * 0.45));
      victim.armor -= absorbed;
      dmg -= absorbed;
    }
    victim.hp -= Math.max(1, dmg);

    if (attacker.id === this.playerId) {
      this.onHitConfirm(headshot, victim.hp <= 0);
    }
    if (victim.id === this.playerId) {
      this.onPlayerDamaged(attacker.x, attacker.z, dmg);
    }

    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.deaths += 1;
      victim.respawnAt = performance.now() + (this.config.mode === 'bomb' ? 999999 : 3200);

      if (victim.carryingFlag === 'alpha') {
        this.flags.alpha = { x: victim.x, y: 0, z: victim.z, atBase: false, carrierId: null };
        victim.carryingFlag = null;
      } else if (victim.carryingFlag === 'bravo') {
        this.flags.bravo = { x: victim.x, y: 0, z: victim.z, atBase: false, carrierId: null };
        victim.carryingFlag = null;
      }

      attacker.kills += 1;
      attacker.score += headshot ? 150 : 100;
      if (attacker.id === this.playerId && headshot) {
        this.playerHeadshots += 1;
      }

      if (this.config.mode === 'tdm' || this.config.mode === 'bot_match') {
        if (attacker.team === 'alpha') this.alphaScore += 1;
        else if (attacker.team === 'bravo') this.bravoScore += 1;
      } else if (this.config.mode === 'zombie' && attacker.team === 'alpha') {
        this.alphaScore += 1;
      } else if (this.config.mode === 'arms_race') {
        attacker.armsTier += 1;
        if (attacker.armsTier >= ARMS_RACE_LADDER.length) {
          this.finishMatch(`${attacker.name} Completed Arms Race!`);
        } else {
          attacker.weaponId = ARMS_RACE_LADDER[attacker.armsTier];
        }
      }

      this.onKillFeed({
        id: `${Date.now()}_${Math.random()}`,
        killerName: attacker.name,
        killerTeam: attacker.team,
        victimName: victim.name,
        victimTeam: victim.team,
        weaponName,
        headshot,
        timestamp: Date.now(),
      });

      this.checkWinConditions(attacker);
    }
  }

  private checkWinConditions(lastAttacker?: SimActor) {
    if (this.matchEnded) return;
    if (this.config.mode === 'tdm' || this.config.mode === 'bot_match') {
      if (this.alphaScore >= this.config.scoreLimit) {
        this.finishMatch('Alpha Squad Victory');
      } else if (this.bravoScore >= this.config.scoreLimit) {
        this.finishMatch('Bravo Squad Victory');
      }
    } else if (this.config.mode === 'dm' && lastAttacker && lastAttacker.kills >= this.config.scoreLimit) {
      this.finishMatch(`${lastAttacker.name} Wins Deathmatch`);
    } else if (this.config.mode === 'bomb') {
      let alphaAlive = 0;
      let bravoAlive = 0;
      for (const a of this.actors.values()) {
        if (!a.alive) continue;
        if (a.team === 'alpha') alphaAlive += 1;
        if (a.team === 'bravo') bravoAlive += 1;
      }
      if (bravoAlive === 0) {
        this.alphaScore += 1;
        this.resetBombRound('Alpha Eliminated Bravo');
      } else if (alphaAlive === 0 && !this.bombState.planted) {
        this.bravoScore += 1;
        this.resetBombRound('Bravo Eliminated Alpha');
      }
    }
  }

  private resetBombRound(note: string) {
    if (this.alphaScore >= this.config.scoreLimit) {
      this.finishMatch('Alpha Squad Wins Bomb Defusal');
      return;
    }
    if (this.bravoScore >= this.config.scoreLimit) {
      this.finishMatch('Bravo Squad Wins Bomb Defusal');
      return;
    }
    this.roundNumber += 1;
    this.bombState.planted = false;
    this.bombState.site = null;
    this.bombState.fuseRemainingSec = 35;
    this.bombPlantProgress = 0;
    this.bombDefuseProgress = 0;
    void note;
    for (const a of this.actors.values()) {
      const sp = this.getSpawn(a.team);
      a.x = sp.x;
      a.z = sp.z;
      a.hp = a.maxHp;
      a.armor = 50;
      a.alive = true;
    }
  }

  private finishMatch(winnerText: string) {
    this.matchEnded = true;
    this.winnerText = winnerText;
  }

  public step(dt: number, playerInteracting: boolean): { interactPrompt: string | null } {
    if (this.matchEnded) return { interactPrompt: null };

    const now = performance.now();
    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
    if (this.timeRemainingSec <= 0) {
      if (this.config.mode === 'zombie') {
        this.finishMatch(`Survived ${this.waveNumber} Waves!`);
      } else if (this.config.mode === 'dm' || this.config.mode === 'arms_race') {
        const sorted = [...this.actors.values()].sort((a, b) => b.kills - a.kills);
        this.finishMatch(`${sorted[0]?.name || 'Operator'} Leads at Time Up`);
      } else {
        this.finishMatch(
          this.alphaScore > this.bravoScore
            ? 'Alpha Squad Victory'
            : this.bravoScore > this.alphaScore
            ? 'Bravo Squad Victory'
            : 'Match Draw'
        );
      }
      return { interactPrompt: null };
    }

    // Zombie wave check
    if (this.config.mode === 'zombie') {
      let aliveZombies = 0;
      for (const a of this.actors.values()) {
        if (a.team === 'zombie' && a.alive) aliveZombies += 1;
      }
      if (aliveZombies === 0 && now > this.waveCooldownAt) {
        if (this.waveCooldownAt === 0) {
          this.waveCooldownAt = now + 2500;
        } else {
          this.waveCooldownAt = 0;
          this.waveNumber += 1;
          const p = this.getLocalPlayer();
          p.hp = Math.min(100, p.hp + 35);
          p.armor = Math.min(100, p.armor + 25);
          // Clear old zombies and spawn next wave
          for (const [id, a] of this.actors.entries()) {
            if (a.team === 'zombie') this.actors.delete(id);
          }
          this.spawnBots(this.config.botCount + this.waveNumber * 2, true);
        }
      }
      const p = this.getLocalPlayer();
      if (!p.alive) {
        this.finishMatch(`Overrun on Wave ${this.waveNumber}`);
        return { interactPrompt: null };
      }
    }

    // Bomb fuse countdown
    let interactPrompt: string | null = null;
    const localPlayer = this.getLocalPlayer();
    if (this.config.mode === 'bomb' && localPlayer.alive) {
      if (!this.bombState.planted) {
        const dA = Math.hypot(localPlayer.x - this.mapSpec.bombSiteA.x, localPlayer.z - this.mapSpec.bombSiteA.z);
        const dB = Math.hypot(localPlayer.x - this.mapSpec.bombSiteB.x, localPlayer.z - this.mapSpec.bombSiteB.z);
        const nearSite = dA < 3.5 ? 'A' : dB < 3.5 ? 'B' : null;
        if (nearSite) {
          interactPrompt = `Hold [E] to Plant C4 at Site ${nearSite} (${Math.round(this.bombPlantProgress * 100)}%)`;
          if (playerInteracting) {
            this.bombPlantProgress += dt / 2.2;
            if (this.bombPlantProgress >= 1) {
              const siteVec = nearSite === 'A' ? this.mapSpec.bombSiteA : this.mapSpec.bombSiteB;
              this.bombState = {
                planted: true,
                site: nearSite,
                x: siteVec.x,
                y: 0,
                z: siteVec.z,
                fuseRemainingSec: 35,
                defusingBy: null,
              };
              this.bombPlantProgress = 0;
            }
          } else {
            this.bombPlantProgress = Math.max(0, this.bombPlantProgress - dt);
          }
        }
      } else {
        this.bombState.fuseRemainingSec -= dt;
        const dBomb = Math.hypot(localPlayer.x - this.bombState.x, localPlayer.z - this.bombState.z);
        if (dBomb < 3.2 && localPlayer.team === 'bravo') {
          interactPrompt = `Hold [E] to Defuse C4 (${Math.round(this.bombDefuseProgress * 100)}%)`;
          if (playerInteracting) {
            this.bombDefuseProgress += dt / 3.0;
            if (this.bombDefuseProgress >= 1) {
              this.bravoScore += 1;
              this.resetBombRound('C4 Defused');
            }
          }
        }
        if (this.bombState.fuseRemainingSec <= 0) {
          this.onExplosion(this.bombState.x, 0.5, this.bombState.z);
          this.alphaScore += 1;
          this.resetBombRound('C4 Detonated');
        }
      }
    }

    // Respawns & CTF checks
    for (const actor of this.actors.values()) {
      if (!actor.alive && this.config.mode !== 'zombie' && this.config.mode !== 'bomb' && now >= actor.respawnAt) {
        const sp = this.getSpawn(actor.team);
        actor.x = sp.x;
        actor.y = 0;
        actor.z = sp.z;
        actor.hp = actor.maxHp;
        actor.armor = 35;
        actor.alive = true;
      }

      if (this.config.mode === 'ctf' && actor.alive) {
        if (actor.team === 'alpha') {
          if (!this.flags.bravo.carrierId && Math.hypot(actor.x - this.flags.bravo.x, actor.z - this.flags.bravo.z) < 2.2) {
            this.flags.bravo.carrierId = actor.id;
            this.flags.bravo.atBase = false;
            actor.carryingFlag = 'bravo';
          }
          if (!this.flags.alpha.atBase && !this.flags.alpha.carrierId && Math.hypot(actor.x - this.flags.alpha.x, actor.z - this.flags.alpha.z) < 2.0) {
            this.flags.alpha = { x: this.mapSpec.flagAlpha.x, y: 0, z: this.mapSpec.flagAlpha.z, atBase: true, carrierId: null };
          }
          if (actor.carryingFlag === 'bravo' && this.flags.alpha.atBase && Math.hypot(actor.x - this.mapSpec.flagAlpha.x, actor.z - this.mapSpec.flagAlpha.z) < 2.4) {
            this.alphaScore += 1;
            actor.score += 300;
            actor.carryingFlag = null;
            this.flags.bravo = { x: this.mapSpec.flagBravo.x, y: 0, z: this.mapSpec.flagBravo.z, atBase: true, carrierId: null };
            if (this.alphaScore >= this.config.scoreLimit) this.finishMatch('Alpha Squad Captured All Flags!');
          }
        } else if (actor.team === 'bravo') {
          if (!this.flags.alpha.carrierId && Math.hypot(actor.x - this.flags.alpha.x, actor.z - this.flags.alpha.z) < 2.2) {
            this.flags.alpha.carrierId = actor.id;
            this.flags.alpha.atBase = false;
            actor.carryingFlag = 'alpha';
          }
          if (!this.flags.bravo.atBase && !this.flags.bravo.carrierId && Math.hypot(actor.x - this.flags.bravo.x, actor.z - this.flags.bravo.z) < 2.0) {
            this.flags.bravo = { x: this.mapSpec.flagBravo.x, y: 0, z: this.mapSpec.flagBravo.z, atBase: true, carrierId: null };
          }
          if (actor.carryingFlag === 'alpha' && this.flags.bravo.atBase && Math.hypot(actor.x - this.mapSpec.flagBravo.x, actor.z - this.mapSpec.flagBravo.z) < 2.4) {
            this.bravoScore += 1;
            actor.score += 300;
            actor.carryingFlag = null;
            this.flags.alpha = { x: this.mapSpec.flagAlpha.x, y: 0, z: this.mapSpec.flagAlpha.z, atBase: true, carrierId: null };
            if (this.bravoScore >= this.config.scoreLimit) this.finishMatch('Bravo Squad Captured All Flags!');
          }
        }
      }

      if (actor.isBot && actor.alive) {
        this.stepBot(actor, dt, now);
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

    return { interactPrompt };
  }

  private stepBot(bot: SimActor, dt: number, now: number) {
    let nearest: SimActor | null = null;
    let nearestDist = 999;

    for (const other of this.actors.values()) {
      if (other.id === bot.id || !other.alive) continue;
      if (this.config.mode !== 'dm' && this.config.mode !== 'arms_race' && other.team === bot.team) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = other;
      }
    }

    const eyeBot = { x: bot.x, y: EYE_HEIGHT_STAND, z: bot.z };
    const sees =
      nearest &&
      nearestDist < 48 &&
      hasLineOfSight(
        eyeBot,
        {
          x: nearest.x,
          y: nearest.crouching ? EYE_HEIGHT_CROUCH : PLAYER_HEIGHT_STAND - 0.3,
          z: nearest.z,
        },
        this.mapSpec
      );

    if (sees && nearest) {
      const dx = nearest.x - bot.x;
      const dz = nearest.z - bot.z;
      bot.yaw = Math.atan2(-dx, -dz);

      if (bot.team === 'zombie') {
        if (nearestDist > 1.7) {
          const step = (4.6 + this.waveNumber * 0.25) * dt;
          const res = resolvePlayerCollisions(
            { x: bot.x + (dx / nearestDist) * step, y: 0, z: bot.z + (dz / nearestDist) * step },
            this.mapSpec
          );
          bot.x = res.x;
          bot.z = res.z;
        } else if (now - bot.lastFireAt > 850) {
          bot.lastFireAt = now;
          this.applyDamage(bot, nearest, 18, false, 'Infected Claw');
        }
        return;
      }

      // Strafe while shooting
      const strafeDir = Math.sin(now * 0.002 + bot.x) > 0 ? 1 : -1;
      const perpX = (-dz / Math.max(1, nearestDist)) * strafeDir * 2.2 * dt;
      const perpZ = (dx / Math.max(1, nearestDist)) * strafeDir * 2.2 * dt;
      const res = resolvePlayerCollisions({ x: bot.x + perpX, y: 0, z: bot.z + perpZ }, this.mapSpec);
      bot.x = res.x;
      bot.z = res.z;

      const cooldown =
        this.config.botDifficulty === 'Veteran'
          ? 360
          : this.config.botDifficulty === 'Hard'
          ? 520
          : this.config.botDifficulty === 'Medium'
          ? 780
          : 1150;

      if (now - bot.lastFireAt > cooldown) {
        bot.lastFireAt = now;
        const acc =
          this.config.botDifficulty === 'Veteran'
            ? 0.54
            : this.config.botDifficulty === 'Hard'
            ? 0.38
            : this.config.botDifficulty === 'Medium'
            ? 0.24
            : 0.12;
        const hit = Math.random() < acc;
        const targetY = nearest.crouching ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND - 0.15;
        this.onActorFire?.(
          bot.x,
          EYE_HEIGHT_STAND - 0.25,
          bot.z,
          nearest.x + (hit ? 0 : (Math.random() - 0.5) * 1.4),
          targetY + (hit ? 0 : (Math.random() - 0.5) * 0.6),
          nearest.z + (hit ? 0 : (Math.random() - 0.5) * 1.4),
          bot.weaponId
        );
        if (hit) {
          const wep = getWeaponById(bot.weaponId);
          this.applyDamage(bot, nearest, wep.damage * 0.65, Math.random() < 0.14, wep.name);
        }
      }
      return;
    }

    // Roam toward objective / enemy
    if (now > bot.aiNextDecisionAt || Math.hypot(bot.aiTargetX - bot.x, bot.aiTargetZ - bot.z) < 2) {
      bot.aiNextDecisionAt = now + 2000 + Math.random() * 1800;
      const b = this.mapSpec.sizeHalf - 6;
      if (this.config.mode === 'ctf' && bot.carryingFlag) {
        const home = bot.team === 'alpha' ? this.mapSpec.flagAlpha : this.mapSpec.flagBravo;
        bot.aiTargetX = home.x;
        bot.aiTargetZ = home.z;
      } else if (nearest) {
        bot.aiTargetX = nearest.x * 0.65 + (Math.random() - 0.5) * 14;
        bot.aiTargetZ = nearest.z * 0.65 + (Math.random() - 0.5) * 14;
      } else {
        bot.aiTargetX = (Math.random() - 0.5) * b * 1.4;
        bot.aiTargetZ = (Math.random() - 0.5) * b * 1.4;
      }
    }

    const dx = bot.aiTargetX - bot.x;
    const dz = bot.aiTargetZ - bot.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.4) {
      bot.yaw = Math.atan2(-dx, -dz);
      const speed = bot.team === 'zombie' ? 4.8 : 4.1;
      const res = resolvePlayerCollisions(
        { x: bot.x + (dx / d) * speed * dt, y: 0, z: bot.z + (dz / d) * speed * dt },
        this.mapSpec
      );
      bot.x = res.x;
      bot.z = res.z;
    }
  }

  public getSnapshot(): MatchSnapshot {
    return {
      serverId: 'offline_local',
      mode: this.config.mode,
      mapId: this.config.mapId,
      timeRemainingSec: Math.ceil(this.timeRemainingSec),
      alphaScore: this.alphaScore,
      bravoScore: this.bravoScore,
      roundNumber: this.roundNumber,
      waveNumber: this.waveNumber,
      bombState: this.bombState,
      flags: this.flags,
      players: [...this.actors.values()],
      matchEnded: this.matchEnded,
      winnerText: this.winnerText,
      ownerDisplay: this.config.playerName,
      ownerLeid: null,
    };
  }
}
