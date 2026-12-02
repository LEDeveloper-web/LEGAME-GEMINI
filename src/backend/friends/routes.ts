import { Router } from 'express';
import type { FriendEntry, GameModeId, MapId, RegionId, ServerInviteItem } from '../../shared/types.ts';
import {
  createFriendship,
  createServerInviteRecord,
  deleteFriendship,
  findFriendshipPair,
  getAccountByLeid,
  getAccountsByIds,
  getFriendshipById,
  listFriendshipsForAccount,
  listPendingInvitesForAccount,
  respondToServerInviteRecord,
  searchAccountsByName,
  updateFriendship,
} from '../accounts/service.ts';
import { requireAuth, type AuthRequest } from '../auth/middleware.ts';
import { sanitizeString } from '../security/rateLimit.ts';
import {
  getOnlineStatusForAccount,
  getServerById,
  markServerInviteForLeid,
  pushEventToAccount,
} from '../servers/manager.ts';

export const friendsRouter = Router();

friendsRouter.get('/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const mode = sanitizeString(req.query.mode, 16) || 'name';
    const q = sanitizeString(req.query.q, 32);
    if (!q) return res.json({ results: [] });

    if (mode === 'leid') {
      const normalized = q.toUpperCase();
      if (!/^LEID-\d+$/.test(normalized)) {
        return res.json({ results: [] });
      }
      const r = await getAccountByLeid(normalized);
      if (!r) return res.json({ results: [] });

      const status = getOnlineStatusForAccount(r.id);
      return res.json({
        results: [
          {
            id: r.id,
            leid: r.leid,
            username: r.username,
            displayName: r.displayName,
            avatarColor: r.avatarColor,
            avatarInitials: r.avatarInitials,
            level: r.level,
            region: r.region,
            verified: r.verified,
            online: status.online,
          },
        ],
      });
    }

    const rows = await searchAccountsByName(q, req.account!.id, 20);
    const results = rows.map((r) => {
      const status = getOnlineStatusForAccount(r.id);
      return {
        id: r.id,
        leid: r.leid,
        username: r.username,
        displayName: r.displayName,
        avatarColor: r.avatarColor,
        avatarInitials: r.avatarInitials,
        level: r.level,
        region: r.region as RegionId,
        verified: r.verified,
        online: status.online,
      };
    });

    res.json({ results });
  } catch (error) {
    console.error('Friend search error:', error);
    res.status(500).json({ error: 'Search failed.' });
  }
});

friendsRouter.get('/list', requireAuth, async (req: AuthRequest, res) => {
  try {
    const myId = req.account!.id;
    const rows = await listFriendshipsForAccount(myId);
    const otherIds = rows.map((f) => (f.requesterId === myId ? f.addresseeId : f.requesterId));
    const accountMap = await getAccountsByIds(otherIds);

    const entries: FriendEntry[] = [];
    for (const f of rows) {
      const otherId = f.requesterId === myId ? f.addresseeId : f.requesterId;
      const other = accountMap.get(otherId);
      if (!other) continue;

      let mappedStatus: FriendEntry['status'] = 'accepted';
      if (f.status === 'blocked') {
        if (f.requesterId !== myId) continue;
        mappedStatus = 'blocked';
      } else if (f.status === 'pending') {
        mappedStatus = f.requesterId === myId ? 'pending_outgoing' : 'pending_incoming';
      }

      const presence = getOnlineStatusForAccount(other.id);
      entries.push({
        friendshipId: f.id,
        id: other.id,
        leid: other.leid,
        username: other.username,
        displayName: other.displayName,
        avatarColor: other.avatarColor,
        avatarInitials: other.avatarInitials,
        level: other.level,
        region: other.region as RegionId,
        verified: other.verified,
        online: mappedStatus === 'accepted' ? presence.online : false,
        currentServerId: mappedStatus === 'accepted' ? presence.serverId : null,
        currentServerName: mappedStatus === 'accepted' ? presence.serverName : null,
        status: mappedStatus,
      });
    }

    res.json({ friends: entries });
  } catch (error) {
    console.error('Friends list error:', error);
    res.status(500).json({ error: 'Failed to load friends.' });
  }
});

friendsRouter.post('/request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetLeid = sanitizeString(req.body?.targetLeid, 24).toUpperCase();
    const target = await getAccountByLeid(targetLeid);
    if (!target) return res.status(404).json({ error: 'Account not found.' });
    if (target.id === req.account!.id) {
      return res.status(400).json({ error: 'Cannot add yourself.' });
    }

    const existing = await findFriendshipPair(req.account!.id, target.id);
    if (existing) {
      return res.status(409).json({ error: 'Friendship or request already exists.' });
    }

    await createFriendship({
      requesterId: req.account!.id,
      addresseeId: target.id,
      status: 'pending',
    });

    pushEventToAccount(target.id, {
      type: 'friend_request',
      fromLeid: req.account!.leid,
      fromDisplayName: req.account!.displayName,
    });

    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Friend request error:', error);
    res.status(500).json({ error: 'Failed to send friend request.' });
  }
});

friendsRouter.post('/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const friendshipId = Number(req.body?.friendshipId);
    const action = sanitizeString(req.body?.action, 16);
    const row = await getFriendshipById(friendshipId);
    if (!row) return res.status(404).json({ error: 'Record not found.' });

    const myId = req.account!.id;
    if (row.requesterId !== myId && row.addresseeId !== myId) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    if (action === 'accept' && row.addresseeId === myId) {
      await updateFriendship(friendshipId, { status: 'accepted' });
    } else if (
      action === 'reject' ||
      action === 'cancel' ||
      action === 'remove' ||
      action === 'unblock'
    ) {
      await deleteFriendship(friendshipId);
    } else if (action === 'block') {
      await updateFriendship(friendshipId, {
        requesterId: myId,
        addresseeId: row.requesterId === myId ? row.addresseeId : row.requesterId,
        status: 'blocked',
      });
    } else {
      return res.status(400).json({ error: 'Invalid action.' });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Friend respond error:', error);
    res.status(500).json({ error: 'Action failed.' });
  }
});

friendsRouter.post('/block-leid', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetLeid = sanitizeString(req.body?.targetLeid, 24).toUpperCase();
    const target = await getAccountByLeid(targetLeid);
    if (!target || target.id === req.account!.id) {
      return res.status(400).json({ error: 'Invalid target account.' });
    }

    const existing = await findFriendshipPair(req.account!.id, target.id);
    if (existing) {
      await updateFriendship(existing.id, {
        requesterId: req.account!.id,
        addresseeId: target.id,
        status: 'blocked',
      });
    } else {
      await createFriendship({
        requesterId: req.account!.id,
        addresseeId: target.id,
        status: 'blocked',
      });
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Block failed.' });
  }
});

friendsRouter.post('/invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const targetLeid = sanitizeString(req.body?.targetLeid, 24).toUpperCase();
    const serverId = sanitizeString(req.body?.serverId, 40);
    const srv = getServerById(serverId);
    if (!srv) return res.status(404).json({ error: 'Server is not active.' });

    const target = await getAccountByLeid(targetLeid);
    if (!target) return res.status(404).json({ error: 'Friend not found.' });

    const inserted = await createServerInviteRecord({
      serverId: srv.id,
      serverName: srv.name,
      mapId: srv.mapId,
      mode: srv.mode,
      requiresPasscode: Boolean(srv.passcodeHash),
      allowInviteBypass: srv.allowInviteBypass,
      fromAccountId: req.account!.id,
      toAccountId: target.id,
    });

    if (srv.allowInviteBypass) {
      markServerInviteForLeid(srv.id, target.leid);
    }

    const invitePayload: ServerInviteItem = {
      id: inserted.id,
      serverId: srv.id,
      serverName: srv.name,
      mapId: srv.mapId,
      mode: srv.mode,
      requiresPasscode: Boolean(srv.passcodeHash),
      allowInviteBypass: srv.allowInviteBypass,
      fromLeid: req.account!.leid,
      fromDisplayName: req.account!.displayName,
      createdAt: inserted.createdAtIso,
    };

    pushEventToAccount(target.id, { type: 'server_invite', invite: invitePayload });
    res.status(201).json({ invite: invitePayload });
  } catch (error) {
    console.error('Send invite error:', error);
    res.status(500).json({ error: 'Failed to send server invite.' });
  }
});

friendsRouter.get('/invites', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await listPendingInvitesForAccount(req.account!.id);
    const invites: ServerInviteItem[] = rows
      .filter((r) => Boolean(getServerById(r.invite.serverId)))
      .map((r) => ({
        id: r.invite.id,
        serverId: r.invite.serverId,
        serverName: r.invite.serverName,
        mapId: r.invite.mapId as MapId,
        mode: r.invite.mode as GameModeId,
        requiresPasscode: r.invite.requiresPasscode,
        allowInviteBypass: r.invite.allowInviteBypass,
        fromLeid: r.fromLeid,
        fromDisplayName: r.fromDisplayName,
        createdAt: r.createdAtIso,
      }));

    res.json({ invites });
  } catch {
    res.status(500).json({ error: 'Failed to load invites.' });
  }
});

friendsRouter.post('/invites/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  try {
    const inviteId = Number(req.params.id);
    const action = sanitizeString(req.body?.action, 16);
    const status = action === 'accept' ? 'accepted' : 'declined';

    await respondToServerInviteRecord(inviteId, req.account!.id, status);
    res.json({ ok: true, status });
  } catch {
    res.status(500).json({ error: 'Failed to respond to invite.' });
  }
});
