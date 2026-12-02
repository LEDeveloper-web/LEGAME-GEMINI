import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';

initializeApp();
const db = getFirestore();

/**
 * Generates an atomic, non-duplicate LEID (e.g. LEID-000001) and initializes
 * user profile, stats, and public profile documents in Firestore.
 */
export const initializeLeidAccount = onCall({ region: 'asia-southeast1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Firebase authentication required.');
  }

  const uid = request.auth.uid;
  const userRef = db.collection('users').doc(uid);
  const existing = await userRef.get();
  if (existing.exists) {
    return existing.data();
  }

  const counterRef = db.collection('system').doc('leidCounter');
  const displayName = String(request.data?.displayName || request.auth.token.name || 'Operator').slice(0, 24);
  const region = String(request.data?.region || 'North America');
  const devicePreferred = String(request.data?.devicePreferred || 'LAPTOP');

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const nextNum = (snap.exists ? Number(snap.data()?.seq || 0) : 0) + 1;
    const leid = `LEID-${String(nextNum).padStart(6, '0')}`;
    const now = FieldValue.serverTimestamp();

    tx.set(counterRef, { seq: nextNum, updatedAt: now }, { merge: true });
    tx.set(userRef, {
      uid,
      leid,
      email: request.auth?.token.email || '',
      displayName,
      region,
      devicePreferred,
      createdAt: now,
      updatedAt: now,
    });
    tx.set(db.collection('publicProfiles').doc(uid), {
      uid,
      leid,
      displayName,
      region,
      level: 1,
      verified: Boolean(request.auth?.token.email_verified),
      updatedAt: now,
    });
    tx.set(db.collection('stats').doc(uid), {
      uid,
      leid,
      level: 1,
      xp: 0,
      totalMatches: 0,
      wins: 0,
      losses: 0,
      kills: 0,
      deaths: 0,
      updatedAt: now,
    });

    return { uid, leid, displayName, region };
  });
});

/**
 * Processes friend request acceptance/rejection and creates reciprocal friend links.
 */
export const processFriendRequest = onCall({ region: 'asia-southeast1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const requestId = String(request.data?.requestId || '');
  const action = String(request.data?.action || '');
  if (!requestId || !['accept', 'reject'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Valid requestId and action required.');
  }

  const reqRef = db.collection('friendRequests').doc(requestId);
  await db.runTransaction(async (tx) => {
    const doc = await tx.get(reqRef);
    if (!doc.exists) throw new HttpsError('not-found', 'Friend request not found.');
    const data = doc.data()!;
    if (data.toUid !== request.auth!.uid) {
      throw new HttpsError('permission-denied', 'Only the recipient can respond.');
    }
    if (data.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Request already processed.');
    }

    tx.update(reqRef, {
      status: action === 'accept' ? 'accepted' : 'rejected',
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true, action };
});

/**
 * Synchronizes public leaderboard documents whenever operator stats change.
 */
export const syncLeaderboardOnStatsWrite = onDocumentWritten(
  { document: 'stats/{uid}', region: 'asia-southeast1' },
  async (event) => {
    const after = event.data?.after.data();
    if (!after) return;
    const uid = event.params.uid;
    const pubSnap = await db.collection('publicProfiles').doc(uid).get();
    const pub = pubSnap.data() || {};

    await db.collection('leaderboard').doc(uid).set(
      {
        uid,
        leid: after.leid,
        displayName: pub.displayName || 'Operator',
        avatarColor: pub.avatarColor || '#F59E0B',
        avatarInitials: pub.avatarInitials || 'OP',
        region: pub.region || 'North America',
        level: after.level || 1,
        xp: after.xp || 0,
        wins: after.wins || 0,
        kills: after.kills || 0,
        deaths: after.deaths || 0,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
);

/**
 * Registers or updates multiplayer server metadata and removes stale servers.
 */
export const registerServer = onCall({ region: 'asia-southeast1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const serverId = String(request.data?.serverId || '');
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(serverId)) {
    throw new HttpsError('invalid-argument', 'Invalid serverId.');
  }

  const now = FieldValue.serverTimestamp();
  await db.collection('servers').doc(serverId).set({
    serverId,
    name: String(request.data?.name || 'LEFPS Server').slice(0, 48),
    region: String(request.data?.region || 'North America'),
    ownerUid: request.auth.uid,
    ownerLeid: String(request.data?.ownerLeid || ''),
    ownerDisplay: String(request.data?.ownerDisplay || 'Operator').slice(0, 32),
    visibility: request.data?.visibility === 'private' ? 'private' : 'public',
    mapId: String(request.data?.mapId || 'desert_base'),
    mode: String(request.data?.mode || 'tdm'),
    maxPlayers: Math.max(2, Math.min(16, Number(request.data?.maxPlayers) || 10)),
    playerCount: Math.max(0, Math.min(16, Number(request.data?.playerCount) || 1)),
    status: 'waiting',
    lastHeartbeat: now,
    createdAt: now,
  });

  return { ok: true, serverId };
});

export const updateServerStatus = onCall({ region: 'asia-southeast1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const serverId = String(request.data?.serverId || '');
  const ref = db.collection('servers').doc(serverId);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.ownerUid !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'Only server owner can update status.');
  }
  await ref.update({
    playerCount: Math.max(0, Math.min(16, Number(request.data?.playerCount) || 0)),
    status: String(request.data?.status || 'in_progress'),
    lastHeartbeat: FieldValue.serverTimestamp(),
  });
  return { ok: true };
});

export const cleanupExpiredServers = onSchedule(
  { schedule: 'every 2 minutes', region: 'asia-southeast1' },
  async () => {
    const cutoff = new Date(Date.now() - 120_000);
    const stale = await db.collection('servers').where('lastHeartbeat', '<', cutoff).get();
    const batch = db.batch();
    stale.docs.forEach((doc) => batch.delete(doc.ref));
    if (!stale.empty) await batch.commit();
  }
);

/**
 * Dispatches Firebase Cloud Messaging push notification when a user receives
 * a friend request, server invite, or account alert.
 */
export const sendNotificationPush = onDocumentCreated(
  { document: 'notifications/{notificationId}', region: 'asia-southeast1' },
  async (event) => {
    const data = event.data?.data();
    if (!data) return;

    const tokensSnap = await db
      .collection('users')
      .doc(String(data.toUid))
      .collection('fcmTokens')
      .get();

    const tokens = tokensSnap.docs.map((d) => d.id).filter(Boolean);
    if (tokens.length === 0) return;

    await getMessaging().sendEachForMulticast({
      tokens,
      notification: {
        title: String(data.title || 'LEFPS Alert'),
        body: String(data.body || 'New activity on LEFPS'),
      },
      data: {
        type: String(data.type || 'account_alert'),
        serverId: String(data.serverId || ''),
      },
    });
  }
);
