import type {
  KillFeedEntry,
  MatchSnapshot,
  MultiplayerServerInfo,
  ServerInviteItem,
} from '../../shared/types.ts';
import { getAuthToken } from '../accounts/sessionStore.ts';

export type WsEventHandlers = {
  onConnected?: (clientId: string) => void;
  onAuthOk?: (leid: string | null) => void;
  onDisconnected?: () => void;
  onJoinedServer?: (payload: {
    server: MultiplayerServerInfo;
    playerId: string;
    spawn: { x: number; y: number; z: number };
  }) => void;
  onJoinError?: (error: string) => void;
  onSnapshot?: (snapshot: MatchSnapshot, pingMs: number) => void;
  onKillFeed?: (entry: KillFeedEntry) => void;
  onHitConfirm?: (headshot: boolean) => void;
  onTookDamage?: () => void;
  onServerInvite?: (invite: ServerInviteItem) => void;
  onFriendRequest?: (fromDisplayName: string) => void;
};

export class MultiplayerWsClient {
  private ws: WebSocket | null = null;
  private url: string;
  private handlers: WsEventHandlers;
  private pingTimer: number | null = null;
  private lastPingMs = 0;
  private intentionalClose = false;

  constructor(handlers: WsEventHandlers, customWsUrl?: string) {
    this.handlers = handlers;
    if (customWsUrl) {
      this.url = customWsUrl;
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.url = `${proto}//${window.location.host}/ws`;
    }
  }

  public connect() {
    this.intentionalClose = false;
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.handlers.onDisconnected?.();
      return;
    }

    this.ws.onopen = () => {
      this.authenticate(getAuthToken());
      this.pingTimer = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        }
      }, 3000);
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'welcome') {
          this.handlers.onConnected?.(msg.clientId);
        } else if (msg.type === 'auth_ok') {
          this.handlers.onAuthOk?.(msg.leid || null);
        } else if (msg.type === 'pong') {
          this.lastPingMs = Math.max(1, Date.now() - Number(msg.ts || Date.now()));
        } else if (msg.type === 'joined_server') {
          this.handlers.onJoinedServer?.(msg);
        } else if (msg.type === 'join_error') {
          this.handlers.onJoinError?.(msg.error || 'Failed to join server');
        } else if (msg.type === 'snapshot') {
          this.handlers.onSnapshot?.(msg.snapshot, this.lastPingMs);
        } else if (msg.type === 'kill_feed') {
          this.handlers.onKillFeed?.(msg.entry);
        } else if (msg.type === 'hit_confirm') {
          this.handlers.onHitConfirm?.(Boolean(msg.headshot));
        } else if (msg.type === 'took_damage') {
          this.handlers.onTookDamage?.();
        } else if (msg.type === 'server_invite') {
          this.handlers.onServerInvite?.(msg.invite);
        } else if (msg.type === 'friend_request') {
          this.handlers.onFriendRequest?.(msg.fromDisplayName);
        }
      } catch {
        // ignore malformed message
      }
    };

    this.ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.handlers.onDisconnected?.();
      if (!this.intentionalClose) {
        setTimeout(() => {
          if (!this.intentionalClose) this.connect();
        }, 3500);
      }
    };
  }

  public authenticate(token: string | null, displayName?: string, deviceType?: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'auth', token, displayName, deviceType }));
    }
  }

  public joinServer(serverId: string, passcode?: string, weaponId?: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'join_server', serverId, passcode, weaponId }));
    }
  }

  public leaveServer() {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_server' }));
    }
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
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'input', ...payload }));
    }
  };

  public sendShoot = (payload: { yaw: number; pitch: number; ads: boolean }) => {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'shoot', ...payload }));
    }
  };

  public sendReload = () => {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'reload' }));
    }
  };

  public close() {
    this.intentionalClose = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
  }
}
