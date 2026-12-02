import { LEFPS_LOCAL_GAME_VERSION } from '../../shared/lanAddress.ts';
import type {
  BotDifficulty,
  GameModeId,
  KillFeedEntry,
  LanRoomInfo,
  MapId,
  MatchSnapshot,
} from '../../shared/types.ts';

export interface NativeAndroidLanBridge {
  isAvailable(): boolean;
  getNetworkInfo(): string;
  startHosting(configJson: string): string;
  stopHosting(): boolean;
}

declare global {
  interface Window {
    LEFPSNativeHost?: NativeAndroidLanBridge;
  }
}

export function getNativeAndroidHost(): NativeAndroidLanBridge | null {
  if (typeof window !== 'undefined' && window.LEFPSNativeHost?.isAvailable?.()) {
    return window.LEFPSNativeHost;
  }
  return null;
}

export type LanClientHandlers = {
  onLobbyJoined?: (payload: { playerId: string; isHost: boolean; room: LanRoomInfo }) => void;
  onLobbyUpdate?: (room: LanRoomInfo) => void;
  onMatchStarted?: (payload: {
    room: LanRoomInfo;
    playerId: string;
    spawn: { x: number; y: number; z: number };
  }) => void;
  onReturnedToLobby?: (room: LanRoomInfo) => void;
  onSnapshot?: (snapshot: MatchSnapshot, pingMs: number) => void;
  onKillFeed?: (entry: KillFeedEntry) => void;
  onHitConfirm?: (headshot: boolean) => void;
  onTookDamage?: () => void;
  onPingUpdate?: (pingMs: number) => void;
  onJoinError?: (code: string, message: string) => void;
  onKicked?: (reason: string) => void;
  onHostDisconnected?: (reason: string) => void;
  onConnectionLost?: (reason: string) => void;
};

export class LanMultiplayerClient {
  private ws: WebSocket | null = null;
  private ip: string;
  private port: number;
  private handlers: LanClientHandlers;
  private pingTimer: number | null = null;
  private connectTimer: number | null = null;
  private lastPingMs = 1;
  private welcomed = false;
  private joined = false;
  private intentionalClose = false;

  private connectParams: {
    nickname: string;
    leid: string | null;
    weaponId: string;
    passcode?: string;
    hostToken?: string;
  };

  constructor(
    ip: string,
    port: number,
    connectParams: {
      nickname: string;
      leid: string | null;
      weaponId: string;
      passcode?: string;
      hostToken?: string;
    },
    handlers: LanClientHandlers
  ) {
    this.ip = ip;
    this.port = port;
    this.connectParams = connectParams;
    this.handlers = handlers;
  }

  public getPingMs(): number {
    return this.lastPingMs;
  }

  public connect() {
    this.intentionalClose = false;
    this.welcomed = false;
    this.joined = false;

    const wsUrl = `ws://${this.ip}:${this.port}/ws`;
    try {
      this.ws = new WebSocket(wsUrl);
    } catch {
      const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
      const msg = isHttps
        ? `Browser blocked ws://${this.ip}:${this.port} from an HTTPS page. Open LEFPS over http://${this.ip}:3000 or use the Android Host/Client app for direct LAN sockets.`
        : `Host unreachable at ${this.ip}:${this.port}.`;
      this.handlers.onJoinError?.('HOST_UNREACHABLE', msg);
      return;
    }

    this.connectTimer = window.setTimeout(() => {
      if (!this.welcomed && !this.intentionalClose) {
        this.intentionalClose = true;
        try {
          this.ws?.close();
        } catch {
          // ignore
        }
        this.handlers.onJoinError?.(
          'NETWORK_TIMEOUT',
          `Network timeout — no response from ${this.ip}:${this.port}. Check IP, port, and Wi-Fi/Hotspot connection.`
        );
      }
    }, 4500);

    this.ws.onopen = () => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      this.pingTimer = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(
            JSON.stringify({
              type: 'ping',
              ts: Date.now(),
              lastPingMs: this.lastPingMs,
            })
          );
        }
      }, 2000);
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'lan_welcome') {
          this.welcomed = true;
          this.ws?.send(
            JSON.stringify({
              type: 'hello',
              nickname: this.connectParams.nickname,
              leid: this.connectParams.leid,
              weaponId: this.connectParams.weaponId,
              passcode: this.connectParams.passcode || '',
              hostToken: this.connectParams.hostToken || '',
              gameVersion: LEFPS_LOCAL_GAME_VERSION,
            })
          );
        } else if (msg.type === 'pong') {
          this.lastPingMs = Math.max(1, Date.now() - Number(msg.ts || Date.now()));
          this.handlers.onPingUpdate?.(this.lastPingMs);
        } else if (msg.type === 'lobby_joined') {
          this.joined = true;
          this.handlers.onLobbyJoined?.({
            playerId: msg.playerId,
            isHost: Boolean(msg.isHost),
            room: msg.room,
          });
        } else if (msg.type === 'lobby_update') {
          this.handlers.onLobbyUpdate?.(msg.room);
        } else if (msg.type === 'match_started') {
          this.handlers.onMatchStarted?.({
            room: msg.room,
            playerId: msg.playerId,
            spawn: msg.spawn,
          });
        } else if (msg.type === 'returned_to_lobby') {
          this.handlers.onReturnedToLobby?.(msg.room);
        } else if (msg.type === 'snapshot') {
          this.handlers.onSnapshot?.(msg.snapshot, this.lastPingMs);
        } else if (msg.type === 'kill_feed') {
          this.handlers.onKillFeed?.(msg.entry);
        } else if (msg.type === 'hit_confirm') {
          this.handlers.onHitConfirm?.(Boolean(msg.headshot));
        } else if (msg.type === 'took_damage') {
          this.handlers.onTookDamage?.();
        } else if (msg.type === 'join_error') {
          this.intentionalClose = true;
          this.handlers.onJoinError?.(String(msg.code || 'JOIN_ERROR'), String(msg.error || 'Connection rejected.'));
        } else if (msg.type === 'kicked') {
          this.intentionalClose = true;
          this.handlers.onKicked?.(String(msg.reason || 'Kicked by host.'));
        } else if (msg.type === 'host_disconnected') {
          this.intentionalClose = true;
          this.handlers.onHostDisconnected?.(String(msg.reason || 'HOST DISCONNECTED'));
        }
      } catch {
        // ignore malformed frames
      }
    };

    this.ws.onerror = () => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (!this.welcomed && !this.intentionalClose) {
        this.intentionalClose = true;
        this.handlers.onJoinError?.(
          'CONNECTION_REFUSED',
          `Connection refused or host unreachable at ${this.ip}:${this.port}.`
        );
      }
    };

    this.ws.onclose = (ev) => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (this.intentionalClose) return;

      if (!this.welcomed) {
        this.handlers.onJoinError?.(
          'HOST_UNREACHABLE',
          `Unable to reach local server at ${this.ip}:${this.port}.`
        );
      } else if (this.joined) {
        const reason = ev.reason || 'HOST DISCONNECTED';
        if (/host/i.test(reason)) {
          this.handlers.onHostDisconnected?.('HOST DISCONNECTED');
        } else {
          this.handlers.onConnectionLost?.(`Disconnected from ${this.ip}:${this.port}.`);
        }
      }
    };
  }

  public hostStartMatch() {
    this.sendRaw({ type: 'host_start_match' });
  }

  public hostUpdateSettings(patch: {
    mapId?: MapId;
    mode?: GameModeId;
    maxPlayers?: number;
    locked?: boolean;
    passcode?: string;
    allowBots?: boolean;
    botCount?: number;
    botDifficulty?: BotDifficulty;
  }) {
    this.sendRaw({ type: 'host_update_settings', ...patch });
  }

  public hostKickPlayer(targetPlayerId: string) {
    this.sendRaw({ type: 'host_kick_player', targetPlayerId });
  }

  public hostEndMatch() {
    this.sendRaw({ type: 'host_end_match' });
  }

  public hostEndServer() {
    this.intentionalClose = true;
    this.sendRaw({ type: 'host_end_server' });
  }

  public sendInput = (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouching: boolean;
    weaponId: string;
    interacting?: boolean;
  }) => {
    this.sendRaw({ type: 'input', ...payload });
  };

  public sendShoot = (payload: { yaw: number; pitch: number; ads: boolean }) => {
    this.sendRaw({ type: 'shoot', ...payload });
  };

  public sendReload = () => {
    this.sendRaw({ type: 'reload' });
  };

  private sendRaw(payload: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public close() {
    this.intentionalClose = true;
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
  }
}
